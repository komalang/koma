import * as csstree from 'css-tree'
import { deckCssFiles } from '../../lang/css/deck-css'
import { readKomaTheme } from '../../lang/semantics/pages/koma-theme'
import { readWritten } from '../../lang/text'
import { text, walk } from '../../lang/tree'
import { folderPath } from '../resources/folder-path'
import { assetPath } from '../resources/resource-path'
import { readThemeFolder } from './theme-folder'

/** Owned bytes supplied by an approved source; this module never performs I/O. */
export interface ThemeByteFile {
  readonly path: string
  readonly bytes: Uint8Array
}

/** A theme reference authorizes one canonical theme document, never arbitrary Koma documents. */
export function themePackageReference(reference: string) {
  if (/[#?%]/.test(reference)) throw Error('Unsupported theme reference')
  const path = folderPath(reference)
  if (!path) throw Error('A theme must be inside the document folder')
  assetPath(path)
  const explicit = /(?:^|\/)theme\.koma$/.test(path)
  const directory = explicit ? path.slice(0, -'theme.koma'.length).replace(/\/$/, '') : path
  const prefix = directory ? `${directory}/` : ''
  return { directory, prefix, file: `${prefix}theme.koma`, explicit }
}

/** Preserve image material referenced by the theme source, without following document links. */
function themePackageImages(
  source: string,
  unavailable?: (path: string) => void,
): ReadonlySet<string> {
  const paths = new Set<string>()
  walk(readWritten(source).tree, (node) => {
    if (node.head !== 'img') return undefined
    const reference = text(node, 'src') ?? ''
    if (/^data:image\//i.test(reference)) return undefined
    const refuse = () => {
      if (unavailable) {
        unavailable(reference)
        return undefined
      }
      throw Error('A theme image dependency cannot be included safely')
    }
    if (/[#?%\\]/.test(reference) || reference.split('/').includes('..')) return refuse()
    const path = folderPath(reference)
    if (!path || !/\.(png|jpe?g|gif|svg|webp|avif)$/i.test(path)) return refuse()
    try {
      paths.add(assetPath(path))
    } catch {
      return refuse()
    }
    return undefined
  })
  return paths
}

export interface ApprovedTheme {
  approvedRaw: ReadonlyMap<string, Uint8Array>
  problem?: string
}

/** Analyze approved bytes only; never discover files or resolve the original directory again. */
export function collectThemePackage(folder: string, theme: ApprovedTheme): ThemeByteFile[] {
  const reference = themePackageReference(folder)
  if (theme.problem) throw Error('The approved theme snapshot is incomplete')
  const prefix = reference.prefix,
    selected = new Map<string, Uint8Array>()
  const include = (relative: string) => {
    const path = `${prefix}${relative}`,
      bytes = theme.approvedRaw.get(path)
    if (
      !bytes ||
      relative.split('/').some((part) => !part || part === '.' || part === '..') ||
      /[\\:#?%]/.test(relative)
    )
      throw Error('A referenced theme dependency is unavailable')
    selected.set(path, new Uint8Array(bytes))
    return path
  }
  const decode = (relative: string) =>
    new TextDecoder('utf-8', { fatal: true }).decode(selected.get(include(relative)))
  const authored = theme.approvedRaw.has(reference.file)
  if (reference.explicit && !authored) throw Error('The referenced theme document is unavailable')
  const source = authored ? decode('theme.koma') : undefined
  // The style sheets theme.koma names are carried with it (LANG-002).
  const sheets = new Map(
    source === undefined
      ? []
      : deckCssFiles(source)
          // The theme's layouts/ is not read (THM-002): a sheet there is unavailable.
          .filter((path) => !path.startsWith('layouts/'))
          .map((path) => [path, decode(path)] as const),
  )
  const css = source === undefined ? decode('theme.css') : readKomaTheme(source, sheets).css
  const texts =
    source === undefined
      ? new Map([
          ['theme.css', css],
          ['theme.json', decode('theme.json')],
        ])
      : new Map([['theme.koma', source], ...sheets])
  const parsed = csstree.parse(css, {
    parseCustomProperty: true,
    onParseError: () => {
      throw Error('Unreadable theme dependency')
    },
  })
  csstree.walk(parsed, (part) => {
    if (part.type === 'Raw') throw Error('Unreadable theme dependency')
    if (part.type === 'Function') {
      const decoded = csstree.ident.decode(part.name).toLowerCase()
      if (decoded === 'local') throw Error('An installed font is not an approved package resource')
      if (
        decoded !== part.name.toLowerCase() &&
        ['url', 'image-set', '-webkit-image-set', 'image', 'cross-fade'].includes(decoded)
      )
        throw Error('Unknown escaped theme dependency')
    }
  })
  // Reuse the renderer's exact URL admission and JSON/CSS checks; track only its actual loads.
  class Assets extends Map<string, string> {
    override get(path: string) {
      if (!super.has(path)) return undefined
      return include(path)
    }
  }
  const assets = new Assets(
    [...theme.approvedRaw.keys()].flatMap((path) =>
      path.startsWith(prefix) && /\.(png|jpe?g|gif|svg|webp|avif|woff2?|ttf|otf)$/i.test(path)
        ? [[path.slice(prefix.length), path] as const]
        : [],
    ),
  )
  const checked = readThemeFolder('package', {
    localOnly: true,
    text: texts,
    assets,
  })
  // A rule the theme leaves out for its selector is not an omission; one left out for what it
  // loads is (THM-005).
  const ruleOnly = 'error' in checked ? [] : (checked.leftOut ?? []).filter((issue) => !issue.load)
  if (
    'error' in checked ||
    checked.problems.some((problem) => !ruleOnly.some((issue) => issue.problem === problem))
  )
    throw Error('Theme dependencies cannot be packaged without omissions')
  if (source !== undefined) for (const path of themePackageImages(source)) include(path)
  return [...selected].map(([path, bytes]) => ({ path, bytes }))
}
