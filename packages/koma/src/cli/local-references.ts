import { readDeckCss } from '../core/lang/css/deck-css'
import { readWritten } from '../core/lang/text'
import { type Node, text, walk } from '../core/lang/tree'
import { folderPath } from '../core/model/resources/folder-path'
import { csvPath, tableReferences } from '../core/model/resources/table-resources'
import { themeOf } from '../core/model/themes/theme'
import { MAX_ASSET_BYTES } from '../io/public/document-assets'
import { resourceType } from './local-files'

/** At most this many files a deck uses are looked at when it opens, as for a folder (SRC-007). */
const MAX_REFERENCES = 500
/** At most this many names its text only mentions are looked at. */
const MAX_MENTIONS = 100
/** A mentioned picture larger than this is not read: it may be anything. */
const MAX_MENTIONED_BYTES = 1024 * 1024

/** A run of the characters a file's name may hold where text only mentions it. */
const NAME_RUN = /[^\s"'`()[\]<>{}=,;|*]+/g
/**
 * The extensions a file a deck or its theme names may have (pictures, fonts, CSS, JSON, CSV), at
 * the end of a run or before its `#` or `?`.
 */
const RESOURCE_END =
  /\.(?:png|jpe?g|gif|svg|webp|avif|pdf|woff2?|ttf|otf|css|json|csv|tsv)(?=$|[#?])/gi
/** What may follow a run that ends with a file's name. */
const AFTER_NAME = /[\s"'`()[\]<>{},;|]/

/**
 * The names of files a text mentions: in each run of name characters, the longest start of it
 * that ends with a known extension. Each run is read once, so a long run such as a font written
 * as a `data:` URL takes time in proportion to its length, not its square.
 */
function mentionedNames(source: string): string[] {
  const names: string[] = []
  for (const run of source.matchAll(NAME_RUN)) {
    const name = run[0]
    const after = source[run.index + name.length]
    const closed = after === undefined || AFTER_NAME.test(after)
    let end = 0
    for (const found of name.matchAll(RESOURCE_END)) {
      const at = found.index + found[0].length
      if (found.index > 0 && (at < name.length || closed)) end = at
    }
    if (end > 0) names.push(name.slice(0, end))
  }
  return names
}

/** A whole value that names such a file, spaces allowed, as a quoted attribute may. */
const WHOLE_RESOURCE =
  /^[^"'`()[\]<>{}=,;|*\n]+\.(?:png|jpe?g|gif|svg|webp|avif|pdf|woff2?|ttf|otf|css|json|csv|tsv)$/i

/** Pictures: the only files a mere mention of may bring in. */
const PICTURE = /\.(?:png|jpe?g|gif|svg|webp|avif)$/i

/**
 * `reference`, written in a file in the folder `prefix` (`''` or ending in `/`), from the deck's
 * folder. The prefix is the theme's folder as the deck writes it, not decoded, as the session's
 * `theme` route reads it.
 */
function resolved(prefix: string, reference: string): string | undefined {
  const inFolder = folderPath(reference)
  return inFolder === undefined || inFolder === '' ? undefined : `${prefix}${inFolder}`
}

/** What a style sheet loads: its `url()`s (`used`), and the other strings it holds (`mentioned`). */
function cssReferences(css: string): { used: string[]; mentioned: string[] } {
  const used: string[] = []
  const mentioned: string[] = []
  for (const match of css.matchAll(/url\(\s*(["']?)([^"')]*?)\1\s*\)/gi))
    if (match[2]) used.push(match[2])
  for (const match of css.matchAll(/(["'])([^"'\n]+)\1/g)) if (match[2]) mentioned.push(match[2])
  return { used, mentioned }
}

/** What a Koma text names, relative to its own folder; see `komaReferences`. */
export interface KomaReferences {
  /** Files its syntax tree uses: the `src` of elements and the `url()`s of its CSS. */
  used: string[]
  /** Pictures inline HTML shows: read when they fit what the document may hold, never counted. */
  shown: string[]
  /** Names its text only mentions as files: read when small pictures, never counted. */
  mentioned: string[]
  /** The style sheets its `css:` names. */
  styles: string[]
  /** The theme document its settings name. */
  theme?: string
}

/**
 * The files a Koma text (a deck, or a theme's `theme.koma`) names, written relative to its own
 * folder (CLI-009). What its syntax tree uses — the `src` of elements (pictures, PDF figures, CSV
 * tables), the style sheets its `css:` names and the `url()`s of its written CSS — is `used`: it
 * counts toward the document's limits. Anything else that reads as a file's path (another
 * attribute, inline HTML, a word in its text) is only `mentioned`, so a picture named in a way
 * the reader does not know still shows, but a name in prose never stops the deck opening.
 */
export function komaReferences(source: string): KomaReferences {
  const used = new Set<string>()
  const shown = new Set<string>()
  const mentioned = new Set<string>()
  const read = readWritten(source)
  // A logo (LANG-002) is a picture the deck and its pages use.
  if (read.settings.logo) used.add(read.settings.logo)
  walk(read.tree, (node: Node) => {
    for (const [key] of node.attrs) {
      const value = text(node, key)
      if (!value) continue
      if (key === 'src' || key === 'logo') used.add(value)
      else if (WHOLE_RESOURCE.test(value.trim())) mentioned.add(value)
    }
    return undefined
  })
  for (const table of tableReferences(read.tree)) if (table.path) used.add(table.path)
  const styles = new Set<string>()
  for (const piece of readDeckCss(source).pieces)
    if (piece.kind === 'file') styles.add(piece.path)
    else {
      const css = cssReferences(piece.css)
      for (const reference of css.used) used.add(reference)
      for (const reference of css.mentioned) mentioned.add(reference)
    }
  // Inline HTML's pictures are drawn as the deck's (RND-006), but the text that holds them may be
  // an example in code: shown when they fit, never counted.
  for (const match of source.matchAll(/<img\b[^>]*?\bsrc\s*=\s*(["'])(.*?)\1/gi))
    if (match[2]) shown.add(match[2])
  for (const match of source.matchAll(/\b(?:src|href)\s*=\s*(["'])(.*?)\1/g))
    if (match[2]) mentioned.add(match[2])
  for (const name of mentionedNames(source)) mentioned.add(name)
  for (const reference of used) {
    shown.delete(reference)
    mentioned.delete(reference)
  }
  for (const reference of shown) mentioned.delete(reference)
  const theme = themeDocumentOf(read.settings)
  return {
    used: [...used],
    shown: [...shown],
    mentioned: [...mentioned],
    styles: [...styles],
    ...(theme ? { theme } : {}),
  }
}

/**
 * The theme document a deck's settings name, from its folder, exactly as the session's `theme`
 * route reads it from `buildDeck(...).themeFolder`: not decoded.
 */
function themeDocumentOf(data: Record<string, string>): string | undefined {
  const reference = themeOf({
    data,
    problems: [],
    ...(data.theme !== undefined ? { theme: data.theme } : {}),
  }).folder
  if (!reference || (/\.koma$/i.test(reference) && !/(?:^|\/)theme\.koma$/i.test(reference)))
    return undefined
  return /(?:^|\/)theme\.koma$/i.test(reference) ? reference : `${reference}/theme.koma`
}

/** The session's read-only view of the deck's folder. */
export interface ReferenceFiles {
  name: string
  read(path: string): Promise<{ bytes: Uint8Array }>
  readTheme(path: string): Promise<{ bytes: Uint8Array }>
  readStyle(path: string): Promise<{ bytes: Uint8Array }>
  /** A regular file's size; nothing when it is not one there; throws when it cannot be looked at. */
  inspect(path: string): Promise<number | undefined>
  /** What a file is now (identity, size, times), from its metadata; `''` when it is not there. */
  stamp(path: string): Promise<string>
}

export interface DeckReferences {
  /** The files the deck uses that the page reads when it opens: pictures, fonts, CSS and JSON. */
  paths: string[]
  /** Small pictures the deck only mentions, read when they fit; they never refuse the deck. */
  optional: string[]
  /** Every file the deck uses with its size, the theme document and CSV tables included. */
  sizes: Record<string, number>
  /** Files the deck uses that are there but could not be looked at. */
  unreadable: string[]
}

/** What the deck, its theme and their style sheets name, and what each of those files was then. */
interface Plan {
  theme?: string
  /** The theme's folder, when the deck names a theme: `''` or ending in `/`. */
  themePrefix?: string
  used: Set<string>
  shown: Set<string>
  mentioned: Set<string>
  stamps: Map<string, string>
}

const decode = (bytes: Uint8Array) => new TextDecoder('utf-8', { fatal: true }).decode(bytes)

async function plan(files: ReferenceFiles): Promise<Plan> {
  const stamps = new Map<string, string>()
  const used = new Set<string>()
  const shown = new Set<string>()
  const mentioned = new Set<string>()
  const take = (
    prefix: string,
    read: { used: string[]; shown?: string[]; mentioned: string[] },
  ) => {
    for (const reference of read.shown ?? []) {
      const path = resolved(prefix, reference)
      if (path) shown.add(path)
    }
    for (const reference of read.used) {
      const path = resolved(prefix, reference)
      if (path) used.add(path)
    }
    for (const reference of read.mentioned) {
      const path = resolved(prefix, reference)
      if (path) mentioned.add(path)
    }
  }
  stamps.set(files.name, await files.stamp(files.name))
  const deck = komaReferences(decode((await files.read(files.name)).bytes))
  take('', deck)
  // A deck's style sheet loads pictures relative to the deck, not to itself (LANG-002).
  const styles: { path: string; prefix: string }[] = []
  for (const style of deck.styles) {
    const path = resolved('', style)
    if (path) styles.push({ path, prefix: '' })
  }
  const theme = deck.theme
  let themePrefix: string | undefined
  if (theme) {
    themePrefix = theme.slice(0, -'theme.koma'.length)
    stamps.set(theme, await files.stamp(theme))
    try {
      const read = komaReferences(decode((await files.readTheme(theme)).bytes))
      take(themePrefix, read)
      for (const style of read.styles) {
        const path = resolved(themePrefix, style)
        if (path) styles.push({ path, prefix: themePrefix })
      }
    } catch {
      // Missing, unreadable or not UTF-8: the theme is read, and told of, as before (THM-003).
    }
    // A theme folder without theme.koma is read from these two (THM-002); beside one, they are
    // read so its problems can name them.
    used.add(`${themePrefix}theme.json`)
    styles.push({ path: `${themePrefix}theme.css`, prefix: themePrefix })
  }
  for (const style of styles) {
    used.add(style.path)
    stamps.set(style.path, await files.stamp(style.path))
    try {
      take(style.prefix, cssReferences(decode((await files.readStyle(style.path)).bytes)))
    } catch {
      // Missing, too large or not UTF-8: whether it can be read is told by its own read.
    }
  }
  for (const path of used) {
    shown.delete(path)
    mentioned.delete(path)
  }
  for (const path of shown) mentioned.delete(path)
  return {
    ...(theme ? { theme } : {}),
    ...(themePrefix !== undefined ? { themePrefix } : {}),
    used,
    shown,
    mentioned,
    stamps,
  }
}

/**
 * The files the deck on disk uses (CLI-009), from its syntax tree: its pictures, CSV tables and
 * style sheets, its theme's `theme.koma` with the files it names, and what their CSS loads. Only
 * these are read when the deck opens; nothing else in its folder is looked at, however large.
 * What the deck, its theme and their style sheets name is worked out again only when one of them
 * changed on disk.
 */
export function deckReferences(files: ReferenceFiles) {
  let kept: Plan | undefined
  const current = async () => {
    if (kept) {
      let same = true
      for (const [path, stamp] of kept.stamps)
        if ((await files.stamp(path)) !== stamp) {
          same = false
          break
        }
      if (same) return kept
    }
    kept = await plan(files)
    return kept
  }
  return {
    /** Everything the page reads when the deck opens, with sizes (CLI-009). */
    async all(): Promise<DeckReferences> {
      const { theme, used, shown, mentioned } = await current()
      const sizes: Record<string, number> = {}
      const paths: string[] = []
      const unreadable: string[] = []
      if (theme) {
        try {
          const size = await files.inspect(theme)
          if (size !== undefined) sizes[theme] = size
        } catch {
          unreadable.push(theme)
        }
      }
      // Capped before anything is looked at, so a deck naming thousands of files stays quick.
      const candidates = [...used]
        .filter(
          (path) =>
            path !== files.name &&
            path !== theme &&
            (csvPath(path) === path || resourceType(path) !== undefined),
        )
        .sort()
        .slice(0, MAX_REFERENCES)
      for (const path of candidates) {
        let size: number | undefined
        try {
          size = await files.inspect(path)
        } catch {
          unreadable.push(path)
          continue
        }
        if (size === undefined) continue
        sizes[path] = size
        if (csvPath(path) !== path) paths.push(path)
      }
      const optional: string[] = []
      // Pictures inline HTML shows: read when there and within one file's limit; the page takes
      // them only while they fit what the document may still hold.
      const pictures = [...shown]
        .filter((path) => path !== files.name && PICTURE.test(path) && resourceType(path))
        .sort()
        .slice(0, MAX_MENTIONS)
      for (const path of pictures) {
        const size = await files.inspect(path).catch(() => undefined)
        if (size !== undefined && size <= MAX_ASSET_BYTES) optional.push(path)
      }
      const mentions = [...mentioned]
        .filter((path) => path !== files.name && PICTURE.test(path) && resourceType(path))
        .sort()
        .slice(0, MAX_MENTIONS)
      for (const path of mentions) {
        // Only mentioned: one that is not there, cannot be looked at or is large is left out.
        const size = await files.inspect(path).catch(() => undefined)
        if (size !== undefined && size <= MAX_MENTIONED_BYTES) optional.push(path)
      }
      return { paths, optional, sizes, unreadable }
    },
    /** Only the theme's CSS and JSON there are now, for reading the theme again (IO-001). */
    async theme(): Promise<string[]> {
      const { themePrefix, used } = await current()
      if (themePrefix === undefined) return []
      const paths: string[] = []
      for (const path of [...used].sort()) {
        if (!path.startsWith(themePrefix) || !/\.(?:css|json)$/i.test(path)) continue
        if ((await files.inspect(path).catch(() => undefined)) !== undefined) paths.push(path)
      }
      return paths
    },
  }
}
