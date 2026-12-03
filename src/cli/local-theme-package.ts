import { createHash } from 'node:crypto'
import { deckCssFiles } from '../core/lang/css/deck-css'
import { buildDeck } from '../core/model/deck'
import { collectThemePackage, themePackageReference } from '../core/model/themes/theme-package'
import { MAX_ASSET_BYTES, MAX_DOCUMENT_BYTES } from '../io/public/document-assets'
import type { DocumentByteFile } from '../io/public/document-files'
import { readText } from '../io/public/text-format'
import type { exportInBrowser } from './browser'
import { localFiles } from './local-files'

export class UnverifiedThemeFont extends Error {}
const hash = (bytes: Uint8Array) => createHash('sha256').update(bytes).digest('hex')

/** Read-only theme dependency closure for a local document using Node or an injected validator. */
export async function collectLocalThemePackage(
  file: string,
  dist: string,
  source: string,
  expected: string,
  prepare?: typeof exportInBrowser,
): Promise<readonly DocumentByteFile[]> {
  const files = await localFiles(file)
  const check = async () => {
    const now = await files.read(files.name)
    if (
      now.revision !== expected ||
      readText(new TextDecoder('utf-8', { fatal: true }).decode(now.bytes)).text !== source
    )
      throw Error('Document changed during theme package preparation')
  }
  await check()
  const selected = buildDeck(source, undefined).themeFolder
  if (!selected || /[#?%\\]/.test(selected)) throw Error('A local theme.koma is required')
  const reference =
    selected === 'theme.koma' || selected.endsWith('/theme.koma')
      ? selected
      : `${selected}/theme.koma`
  if (/\.koma$/i.test(selected) && !/(?:^|\/)theme\.koma$/.test(selected))
    throw Error('A local theme.koma is required')
  const selection = themePackageReference(reference)
  let themeSource: { bytes: Uint8Array; version: string }
  try {
    themeSource = await files.readTheme(reference)
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT')
      throw Error('A local theme.koma is required')
    throw error
  }
  let result: { themeFiles: readonly DocumentByteFile[] }
  if (prepare) {
    const prepared = await prepare({ file, text: source, reference, to: 'theme-package' }, { dist })
    if (!('themeFiles' in prepared))
      throw Error('The complete theme dependency closure is unavailable')
    result = prepared
  } else {
    const raw = new Map<string, Uint8Array>([[reference, themeSource.bytes]])
    const themeText = new TextDecoder('utf-8', { fatal: true }).decode(themeSource.bytes)
    let size = themeSource.bytes.length
    for (const sheet of deckCssFiles(themeText).filter((path) => !path.startsWith('layouts/'))) {
      const path = `${selection.prefix}${sheet}`
      if (raw.has(path)) continue
      const value = await files.readStyle(path)
      new TextDecoder('utf-8', { fatal: true }).decode(value.bytes)
      size += value.bytes.length
      if (size > MAX_DOCUMENT_BYTES) throw Error('Theme resources exceed the package size limit')
      raw.set(path, value.bytes)
    }
    for (const path of await files.list())
      if (
        path.startsWith(selection.prefix) &&
        /\.(png|jpe?g|gif|svg|webp|avif|woff2?|ttf|otf)$/i.test(path)
      )
        raw.set(path, new Uint8Array())
    const planned = collectThemePackage(reference, { approvedRaw: raw })
    if (planned.length > 500) throw Error('Too many theme resources')
    for (const item of planned) {
      if (/\.(woff2?|ttf|otf)$/i.test(item.path))
        throw new UnverifiedThemeFont('Font redistribution has not been verified')
      if (raw.get(item.path)?.length) continue
      const bytes = (await files.read(item.path)).bytes
      size += bytes.length
      if (size > MAX_DOCUMENT_BYTES) throw Error('Theme resources exceed the package size limit')
      raw.set(item.path, bytes)
    }
    result = { themeFiles: collectThemePackage(reference, { approvedRaw: raw }) }
  }
  if (result.themeFiles.some((item) => /\.(woff2?|ttf|otf)$/i.test(item.path)))
    throw new UnverifiedThemeFont('Font redistribution has not been verified')
  if (
    result.themeFiles.length > 500 ||
    result.themeFiles.reduce((sum, item) => sum + item.bytes.length, 0) > MAX_DOCUMENT_BYTES
  )
    throw Error('Theme package exceeds the size limit')
  const prefix = reference.slice(0, -'theme.koma'.length)
  if (!result.themeFiles.some((item) => item.path === reference))
    throw Error('The selected theme is missing')
  const names = new Set<string>()
  for (const item of result.themeFiles) {
    const name = item.path.normalize('NFC').toLowerCase()
    if (
      names.has(name) ||
      item.bytes.length > MAX_ASSET_BYTES ||
      (item.path !== reference &&
        (!item.path.startsWith(prefix) || !/\.(png|jpe?g|gif|svg|webp|avif|css)$/i.test(item.path)))
    )
      throw Error('Invalid theme dependency')
    names.add(name)
    const current =
      item.path === reference
        ? await files.readTheme(item.path)
        : /\.css$/i.test(item.path)
          ? await files.readStyle(item.path)
          : await files.read(item.path)
    if (current.version !== hash(item.bytes))
      throw Error('Document changed: a theme dependency changed during preparation')
  }
  await check()
  return result.themeFiles.map((item) => ({ path: item.path, bytes: new Uint8Array(item.bytes) }))
}
