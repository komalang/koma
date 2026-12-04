/**
 * A theme folder uses `theme.koma` as its authored appearance and layout source.
 * Folders without it retain the legacy `theme.css` / `theme.json` fallback. It may not hold scripts or
 * pages. The CSS is checked as any theme from elsewhere is (THM-005): a rule it may not use is left
 * out and said at its line, and the rest applies. Its files become local URLs. Retired `templates.md` and `masters.md` files are diagnosed, not
 * parsed. A `layouts/` folder in it is not read at all; `koma lint` notes it (THM-002).
 */
import { parseDocument } from 'yaml'
import { deckCssFiles } from '../../lang/css/deck-css'
import type { MathFont } from '../../lang/css/theme-settings'
import type { KomaTagDeclarations } from '../../lang/semantics/koma-tags'
import type { CustomKomaLayouts } from '../../lang/semantics/pages/koma-layouts'
import { readKomaTheme, themeCssFiles } from '../../lang/semantics/pages/koma-theme'
import { compileKomaStyle } from '../koma-style'
import type { DocumentType } from '../page'
import { checkThemeCss } from './theme-css'
import { locateThemeCss } from './theme-css-issues'

export interface ThemeFolderFiles {
  /** The folder's text files by their path in it: `theme.css` and `theme.json`. */
  localOnly?: boolean
  text: ReadonlyMap<string, string>
  /** Its other files by their path in it, as local URLs. */
  assets: ReadonlyMap<string, string>
}

export interface FolderTheme {
  mathFont?: MathFont
  name: string
  version?: string
  license?: string
  /** The kinds of page it has values for (PAGE-004); slides when it does not say. */
  kinds: DocumentType[]
  /** Its CSS, checked and scoped to the decks whose theme is its id. */
  css: string
  /** Validated Koma slot rectangles in page percentages (THM-011). */
  komaLayouts: CustomKomaLayouts
  komaTags: KomaTagDeclarations
  /** The box styles it declares: a class and the name shown for it (THM-008). */
  boxStyles: BoxStyle[]
  problems: string[]
  /**
   * The problems that each leave one CSS rule or declaration out, the rest of the theme applied
   * (THM-005); each is in `problems` too. `load` marks one left out for what it loads.
   */
  leftOut?: { problem: string; load?: true }[]
}

/** A box style: the class written on the box, and the name the format pane shows (THM-008). */
export interface BoxStyle {
  name: string
  label: string
}

const KINDS: readonly DocumentType[] = ['slide', 'article', 'poster']
const SCRIPT_OR_PAGE = /\.(?:m?js|cjs|wasm|x?html?)$/i
/** A CSS class name for box style declarations in `theme.json` (THM-008). */
const BOX_STYLE_NAME = /^-?[a-zA-Z_][a-zA-Z0-9_-]*$/
/** What lies in the theme's `layouts/` folder, which is not read (THM-002). */
const UNREAD = /^layouts\//

/** Read `boxStyles` display names (`{ quote: 'Quote' }`) from `theme.json` (THM-008). */
function readBoxStyles(raw: unknown, problems: string[]): BoxStyle[] {
  if (raw === undefined) return []
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    problems.push('boxStyles cannot be read')
    return []
  }
  const styles: BoxStyle[] = []
  for (const [name, entry] of Object.entries(raw as Record<string, unknown>)) {
    if (!BOX_STYLE_NAME.test(name)) {
      problems.push(`boxStyles: ${JSON.stringify(name)} is not a class name`)
      continue
    }
    if (typeof entry !== 'string') {
      problems.push(`boxStyles: ${name} cannot be read`)
      continue
    }
    const label = entry.trim()
    if (!label) {
      problems.push(`boxStyles: ${JSON.stringify(name)} has no name to show`)
      continue
    }
    styles.push({ name, label })
  }
  return styles
}

/** The theme in a folder, preferring theme.koma; otherwise the legacy CSS/JSON fallback. */
export function readThemeFolder(
  id: string,
  files: ThemeFolderFiles,
): FolderTheme | { error: string } {
  const asset = (path: string) => (UNREAD.test(path) ? undefined : files.assets.get(path))
  const authored = files.text.get('theme.koma')
  if (authored !== undefined) {
    const read = readKomaTheme(authored, themeCssFiles(files.text))
    const problems = [...read.problems]
    const named = new Set(deckCssFiles(authored))
    for (const path of new Set([...files.text.keys(), ...files.assets.keys()].sort())) {
      if (UNREAD.test(path)) continue
      if ((path === 'theme.css' && !named.has(path)) || path === 'theme.json')
        problems.push(`${path}: not applied because theme.koma is the theme source`)
      else if (SCRIPT_OR_PAGE.test(path))
        problems.push(`${path} is a script or a page, which a theme may not hold`)
    }
    let css = ''
    let leftOut: NonNullable<FolderTheme['leftOut']> = []
    try {
      const checked = compileKomaStyle(read.css, id, 'theme', {
        resolve: asset,
        localOnly: !!files.localOnly,
      })
      // A rule it may not use is left out alone and said where it is written (THM-005).
      css = checked.css
      leftOut = locateThemeCss(authored, themeCssFiles(files.text), checked.issues).map(
        (issue) => ({
          problem: `${issue.file}: ${issue.line === undefined ? '' : `line ${issue.line}: `}CSS: ${issue.detail}`,
          ...(issue.load ? { load: issue.load } : {}),
        }),
      )
      problems.push(...leftOut.map((issue) => issue.problem))
    } catch {
      problems.push('theme.koma: CSS cannot be read; appearance is not applied')
    }
    return {
      name: read.name ?? id,
      ...(read.mathFont ? { mathFont: read.mathFont } : {}),
      kinds: ['slide'],
      css,
      komaLayouts: read.komaLayouts,
      komaTags: read.komaTags,
      boxStyles: read.boxStyles,
      problems,
      ...(leftOut.length ? { leftOut } : {}),
    }
  }
  const css = files.text.get('theme.css')
  if (css === undefined) return { error: 'theme.css is missing' }
  const problems: string[] = []
  if (files.text.has('templates.md'))
    problems.push('templates.md: legacy slide templates are no longer supported')
  if (files.text.has('masters.md'))
    problems.push('masters.md: legacy theme masters are no longer supported')
  const about = readDescription(files.text.get('theme.json'), id, problems)
  for (const path of [...files.text.keys(), ...files.assets.keys()].sort()) {
    if (SCRIPT_OR_PAGE.test(path) && !UNREAD.test(path)) {
      problems.push(`${path} is a script or a page, which a theme may not hold`)
    }
  }
  const checked = checkThemeCss(css, id, {
    resolve: asset,
    localOnly: !!files.localOnly,
  })
  return {
    ...about,
    css: checked.css,
    problems: [...problems, ...checked.problems],
  }
}

/** What `theme.json` says of the theme, with the folder's id and slides standing in for what it lacks. */
function readDescription(json: string | undefined, id: string, problems: string[]) {
  const about: Pick<
    FolderTheme,
    'name' | 'version' | 'license' | 'kinds' | 'boxStyles' | 'komaLayouts' | 'komaTags'
  > = {
    name: id,
    komaLayouts: {},
    komaTags: {},
    kinds: ['slide'],
    boxStyles: [],
  }
  if (json === undefined) {
    problems.push('theme.json is missing; a theme describes its name, version, license and kinds')
    return about
  }
  let data: Record<string, unknown>
  try {
    const parsed: unknown = JSON.parse(json)
    data = typeof parsed === 'object' && parsed !== null ? (parsed as Record<string, unknown>) : {}
  } catch (error) {
    problems.push(`theme.json cannot be read: ${error instanceof Error ? error.message : error}`)
    return about
  }
  // JSON.parse remains the syntax authority. YAML's existing CST reader only checks
  // uniqueness, including escaped spellings of the same JSON object key.
  const duplicates = parseDocument(json, { uniqueKeys: true, prettyErrors: false }).errors.filter(
    (error) => error.code === 'DUPLICATE_KEY',
  )
  if (duplicates.length) {
    for (const error of duplicates)
      problems.push(
        `theme.json: duplicate object field at UTF-16 offset ${error.pos[0]}; description is not applied`,
      )
    return about
  }
  if (Object.hasOwn(data, 'layouts'))
    problems.push('theme.json: layouts are not applied; define layouts in theme.koma')
  if (typeof data.name === 'string') about.name = data.name
  if (typeof data.version === 'string') about.version = data.version
  if (typeof data.license === 'string') about.license = data.license
  if (Array.isArray(data.kinds)) {
    const kinds: DocumentType[] = []
    for (const raw of data.kinds) {
      const normalized = raw === 'document' ? 'article' : raw
      if (KINDS.includes(normalized as DocumentType)) {
        kinds.push(normalized as DocumentType)
      } else {
        problems.push(`"${raw}" is not a kind of page`)
      }
    }
    if (kinds.length > 0) about.kinds = kinds
  }
  about.boxStyles = readBoxStyles(data.boxStyles, problems)
  return about
}
