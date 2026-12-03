import { constants } from 'node:fs'
import { lstat, mkdir, open, realpath } from 'node:fs/promises'
import { basename, dirname, join, resolve } from 'node:path'
import { deckCssFiles } from '../core/lang/css/deck-css'
import { shippedThemeSource } from '../core/model/themes/official-themes'
import { MAX_DOCUMENT_BYTES } from '../io/public/document-assets'
import { hashDocumentBytes } from '../io/public/document-files'
import { editableThemeClosure, prepareEditableTheme } from '../io/public/editable-theme'
import { localFiles } from './local-files'

export interface CopiedTheme {
  theme: string
  files: { path: string; hash: string }[]
}

/** An editable copy, not a snapshot: no document reference or original resource is written. */
export async function copyTheme(source: string, destination: string): Promise<CopiedTheme> {
  const raw = new Map<string, Uint8Array>()
  const official = shippedThemeSource(source)
  const local = official === undefined ? await localFiles(source) : undefined
  if (local && local.name !== 'theme.koma') throw Error('Select a theme.koma or a built-in theme')
  raw.set(
    'theme.koma',
    official === undefined && local
      ? (await local.read(local.name)).bytes
      : new TextEncoder().encode(official),
  )
  const original = raw.get('theme.koma') as Uint8Array
  // Metadata authorizes planning only. Read exactly the closure, not unrelated local files.
  // The style sheets theme.koma names are read whole, since the plan reads their text (LANG-002).
  if (local)
    for (const path of deckCssFiles(new TextDecoder('utf-8', { fatal: true }).decode(original)))
      raw.set(path, (await local.read(path)).bytes)
  if (local)
    for (const path of await local.list())
      if (/\.(png|jpe?g|gif|svg|webp|avif|woff2?|ttf|otf)$/i.test(path))
        raw.set(path, new Uint8Array())
  const plan = editableThemeClosure('theme.koma', raw)
  let total = original.length
  for (const item of plan)
    if (local && item.path !== 'theme.koma') {
      const bytes = (await local.read(item.path)).bytes
      total += bytes.length
      if (total > MAX_DOCUMENT_BYTES) throw Error('Theme copy exceeds the size limit')
      raw.set(item.path, bytes)
    }
  const closure = editableThemeClosure('theme.koma', raw)
  const files = await prepareEditableTheme('theme.koma', closure)
  if (local)
    for (const file of files) {
      const now = await local.read(file.path)
      if (!Buffer.from(now.bytes).equals(Buffer.from(file.bytes)))
        throw Error('Theme changed during copy preparation')
    }

  const target = resolve(destination)
  // An explicit, absent destination is required. Existing files/directories are never reused.
  const parent = await realpath(dirname(target))
  const root = join(parent, basename(target))
  await mkdir(root)
  const directories = new Set<string>([''])
  const check = async (directory: string) => {
    if ((await lstat(directory)).isSymbolicLink() || (await realpath(directory)) !== directory)
      throw Error('Theme copy directory changed')
  }
  try {
    for (const file of [
      ...files.filter((file) => file.path !== 'theme.koma'),
      ...files.filter((file) => file.path === 'theme.koma'),
    ]) {
      let relative = ''
      await check(root)
      for (const part of file.path.split('/').slice(0, -1)) {
        relative = relative ? `${relative}/${part}` : part
        const directory = join(root, relative)
        if (!directories.has(relative)) {
          await mkdir(directory)
          directories.add(relative)
        }
        await check(directory)
      }
      const path = join(root, file.path)
      const handle = await open(
        path,
        constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL | constants.O_NOFOLLOW,
        0o600,
      )
      try {
        await handle.writeFile(file.bytes)
      } finally {
        await handle.close()
      }
    }
    const copied = await localFiles(join(root, 'theme.koma'))
    for (const file of files)
      if (!Buffer.from((await copied.read(file.path)).bytes).equals(Buffer.from(file.bytes)))
        throw Error('Theme copy readback differs')
  } catch (error) {
    // Retain incomplete output for inspection; never delete files another writer may own.
    throw Error(
      `Theme copy incomplete at ${root}: ${error instanceof Error ? error.message : String(error)}`,
    )
  }
  return {
    theme: join(root, 'theme.koma'),
    files: await Promise.all(
      files.map(async (file) => ({ path: file.path, hash: await hashDocumentBytes(file.bytes) })),
    ),
  }
}
