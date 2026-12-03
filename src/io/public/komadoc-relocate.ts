import * as css from 'css-tree'
import { HELD_BACK } from '../../core/lang/core'
import { readDeckCss } from '../../core/lang/css/deck-css'
import { applyChanges } from '../../core/lang/format'
import { type InlineSpan, parseBlocks } from '../../core/lang/parser/markdown/markdown'
import { writeScopedSetting } from '../../core/lang/parser/scoped-settings'
import { readTag } from '../../core/lang/parser/tag'
import { setKomaSetting, spellSetting } from '../../core/lang/settings'
import { readWritten, setAttrs, type TextChange } from '../../core/lang/text'
import { isElement, nodes, pictureTag, str, text, walk, word } from '../../core/lang/tree'
import { isBuiltInTheme } from '../../core/model/themes/theme'
import { decodeCssFile } from './deck-css-files'
import type { DocumentSnapshot } from './document'
import { assetPath } from './document-assets'
import type { DocumentByteFile } from './document-files'
import { komaDocCssFileResources, komaDocCssResources } from './komadoc-css'
import { packageEditableThemeReference } from './theme-editable-package'
import { validateOwnedTheme } from './theme-owned'
import { themeSnapshotReference } from './theme-snapshot'

/** Build a package-only copy. Unhandled source forms are refused instead of silently changed. */
export function relocateKomaDoc(
  snapshot: DocumentSnapshot,
  approved: readonly DocumentByteFile[] = [],
  keepUnreferenced = false,
  verifiedThemeClosure = false,
): { snapshot: DocumentSnapshot; approved: DocumentByteFile[] } {
  if (snapshot.themeFiles?.length && !keepUnreferenced && !verifiedThemeClosure)
    throw Error('Sharing an owned theme is not yet supported')
  validateOwnedTheme(snapshot.themeFiles)
  const themeFiles = snapshot.themeFiles ?? []
  const records = [...(snapshot.assets ?? []), ...approved, ...themeFiles]
  const keys = new Set(
    records
      .filter((item) => item.path.startsWith('assets/'))
      .map((item) => item.path.normalize('NFC').toLowerCase()),
  )
  const external = records.filter((item) => !item.path.startsWith('assets/'))
  let prefix = 'assets/imported/'
  for (let n = 1; external.length; n++) {
    prefix = `assets/imported${n === 1 ? '' : `-${n}`}/`
    const p = prefix.toLowerCase()
    if (
      ![...keys].some(
        (key) => key.startsWith(p) || p.startsWith(`${key}/`) || key === p.slice(0, -1),
      )
    )
      break
  }
  const mapping = new Map<string, string>()
  for (const item of records) {
    assetPath(item.path)
    const next = item.path.startsWith('assets/') ? item.path : `${prefix}${item.path}`
    assetPath(next)
    mapping.set(item.path, next)
  }
  const parsed = readWritten(snapshot.text)
  if (parsed.findings.some((finding) => HELD_BACK.has(finding.code)))
    throw Error('Cannot relocate incomplete source')
  const used = new Set<string>()
  const ownTheme =
    parsed.settings.theme &&
    (themeSnapshotReference(parsed.settings.theme) ??
      packageEditableThemeReference(parsed.settings.theme))
  if (themeFiles.length && !ownTheme?.startsWith('./assets/'))
    throw Error('The package theme is not a canonical local snapshot')
  const themePrefix = ownTheme?.endsWith('/theme.koma')
    ? ownTheme.slice(2, -'theme.koma'.length)
    : undefined
  if (themeFiles.some((file) => !themePrefix || !file.path.startsWith(themePrefix)))
    throw Error('The package theme resources do not match its reference')
  for (const file of themeFiles) used.add(file.path)
  const remember = (reference: string, where = 'a resource reference') => {
    // Every refusal names what it refused: an empty path says where it was written instead.
    const named = reference.trim() ? reference : `an empty path in ${where}`
    const suffix = /#page=\d+$/.exec(reference)?.[0] ?? ''
    const path = reference.slice(0, reference.length - suffix.length).replace(/^(?:\.\/)+/, '')
    const destination = mapping.get(path)
    if (!destination) throw Error(`Missing or unsupported referenced resource: ${named}`)
    used.add(path)
    return destination + suffix
  }
  const checkTheme = (theme: string | undefined) => {
    if (!theme || isBuiltInTheme(theme)) return
    if (
      themeFiles.length &&
      (themeSnapshotReference(theme) ?? packageEditableThemeReference(theme)) === ownTheme
    )
      return
    throw Error('External theme dependencies are not yet supported')
  }
  checkTheme(parsed.settings.theme)
  const changes: TextChange[] = []
  if (parsed.settings.logo && parsed.settings.logo !== 'none') {
    const logo = remember(parsed.settings.logo)
    if (logo !== parsed.settings.logo) {
      const change = setKomaSetting(snapshot.text, 'logo', logo)
      if (!change) throw Error('The logo setting cannot be safely relocated')
      changes.push(change)
    }
  }
  for (const ref of komaDocCssResources(snapshot.text)) {
    const next = remember(ref.path)
    if (next !== ref.path)
      changes.push({
        from: ref.from,
        to: ref.to,
        insert: css.generate({ type: 'Url', value: next }),
      })
  }
  // The style sheets `css:` names move with the package, and so do the pictures they use: their
  // paths in the settings and in each sheet are rewritten to where the package holds them.
  const sheetPaths = new Set<string>()
  for (const piece of readDeckCss(snapshot.text).pieces) {
    if (piece.kind !== 'file') continue
    sheetPaths.add(piece.path)
    const next = remember(piece.path)
    if (next !== piece.path)
      changes.push({
        from: piece.range.from,
        to: piece.range.to,
        insert: /^[A-Za-z0-9._/-]+$/.test(next) ? next : JSON.stringify(next),
      })
  }
  const sheets = new Map<string, Uint8Array>()
  for (const record of records) {
    if (!sheetPaths.has(record.path) || sheets.has(record.path)) continue
    const written = decodeCssFile(new Uint8Array(record.bytes))
    if (written === undefined) throw Error('A style sheet cannot be read for the package')
    let next = written
    for (const ref of [...komaDocCssFileResources(written)].sort((a, b) => b.from - a.from)) {
      const target = remember(ref.path)
      if (target !== ref.path)
        next = `${next.slice(0, ref.from)}${css.generate({ type: 'Url', value: target })}${next.slice(ref.to)}`
    }
    sheets.set(record.path, new TextEncoder().encode(next))
  }
  const rewritten = <T extends { path: string; bytes: Uint8Array | number[] }>(item: T): T => {
    const bytes = sheets.get(item.path)
    return bytes ? { ...item, bytes } : item
  }
  walk(parsed.tree, (node) => {
    const name = text(node, 'name')
    const own = isElement(node) && (name === 'figure' || name === 'table')
    if (isElement(node) && !own && text(node, 'src'))
      throw Error('A custom source attribute cannot yet be safely relocated')
    checkTheme(text(node, 'theme'))
    const pageIndex = nodes(parsed.tree).indexOf(node)
    const logo = pageIndex >= 0 ? text(node, 'logo') : undefined
    if (logo && logo !== 'none') {
      const nextLogo = remember(logo)
      if (nextLogo !== logo) {
        const change = writeScopedSetting(
          snapshot.text,
          'logo',
          spellSetting(nextLogo, 'logo'),
          pageIndex,
        )
        if (!change) throw Error('The page logo setting cannot be safely relocated')
        changes.push(change)
      }
    }
    if (!own && (node.head !== 'img' || node.generated)) return undefined
    const written = text(node, 'src')
    // A `[table]` or `[figure]` without `src` wraps what it holds (a Markdown table, a picture
    // written inside); it refers to nothing itself, and anything inside is visited on its own.
    if (own && written === undefined) return undefined
    const reference = written ?? ''
    const next = remember(reference, own ? `[${name}]` : 'a Markdown image')
    if (reference === next) return undefined
    if (own) {
      // A figure's picture is its `[image]`'s when it has one (LANG-034).
      const host = name === 'figure' ? pictureTag(node) : node
      const range = host.src?.head
      const tag = range && readTag(snapshot.text.slice(range.from, range.to), false)
      const quoted = tag?.tokens.some((token) => token.t.startsWith('src="'))
      const change =
        (quoted ? null : setAttrs(snapshot.text, host, { src: word(next) })) ??
        setAttrs(snapshot.text, host, { src: str(next) })
      if (!change) throw Error('Cannot safely relocate element source')
      changes.push(change)
      return undefined
    }
    if (!node.at) throw Error('Cannot locate Markdown image source')
    const original = snapshot.text.slice(node.at.from, node.at.to)
    if (original.includes('\n') || original.includes('\r'))
      throw Error('Unsupported Markdown image form')
    const spans: InlineSpan[] = []
    const parsedImage = parseBlocks([original], [node.at.from], spans)
    const urls = spans.filter((span) => span.kind === 'url')
    if (parsedImage.length !== 1 || parsedImage[0]?.head !== 'img' || urls.length !== 1 || !urls[0])
      throw Error('Cannot safely relocate Markdown image')
    const url = urls[0]
    if (snapshot.text.slice(url.from, url.to) !== reference)
      throw Error('Markdown image source changed')
    changes.push({ from: url.from, to: url.to, insert: next })
    return undefined
  })
  const ordered = [...changes].sort((a, b) => a.from - b.from)
  if (ordered.some((change, i) => i > 0 && change.from < (ordered[i - 1]?.to ?? 0)))
    throw Error('Overlapping source changes')
  return {
    snapshot: {
      ...snapshot,
      text: applyChanges(snapshot.text, ordered),
      ...(snapshot.assets
        ? {
            assets: snapshot.assets
              .filter((asset) => keepUnreferenced || used.has(asset.path))
              .map((asset) => ({
                ...rewritten(asset),
                path: mapping.get(asset.path) ?? asset.path,
              })),
          }
        : {}),
    },
    approved: [...approved, ...themeFiles]
      .filter((file) => keepUnreferenced || used.has(file.path))
      .map((file) => ({ ...rewritten(file), path: mapping.get(file.path) ?? file.path })),
  }
}
