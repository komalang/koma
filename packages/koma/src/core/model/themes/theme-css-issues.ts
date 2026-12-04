/**
 * Where each problem in a theme document's CSS is written (THM-005): the rule Koma leaves out is
 * said at its line in `theme.koma`, or at its line in a style sheet the theme's `css:` names, so
 * `koma check`, the editor and the app point at the same place.
 */
import { cssSourceOffset, type DeckCss, deckCssText, readDeckCss } from '../../lang/css/deck-css'
import { type CssIssue, compileKomaStyle } from '../koma-style'

export interface ThemeCssIssue {
  detail: string
  /** The file it is written in: `theme.koma`, or a style sheet its `css:` names. */
  file: string
  /** Its line in that file, when it is known. */
  line?: number
  /** Its line in the theme document: the rule's own, or the `css:` line naming its style sheet. */
  documentLine?: number
  /** Left out for what it loads (`CssIssue.load`). */
  load?: true
}

/** `file:line` for a problem, or the file alone when its line is not known. */
export const themeCssPlace = (issue: ThemeCssIssue) =>
  issue.line === undefined ? issue.file : `${issue.file}:${issue.line}`

const lineAt = (text: string, offset: number) => text.slice(0, offset).split('\n').length

/**
 * Each problem `issues` gives at an offset in the theme's whole sheet (its `css:` pieces joined as
 * `deckCssText` joins them), at its place in the theme document or in the style sheet it names.
 */
export function locateThemeCss(
  source: string,
  cssFiles: ReadonlyMap<string, string> | undefined,
  issues: readonly CssIssue[],
): ThemeCssIssue[] {
  const css = readDeckCss(source)
  const parts: { piece: DeckCss['pieces'][number]; text: string; start: number }[] = []
  let start = 0
  for (const piece of css.pieces) {
    const text = piece.kind === 'inline' ? piece.css : cssFiles?.get(piece.path)
    if (text === undefined) continue
    parts.push({ piece, text, start })
    start += text.length + 1
  }
  const setting = css.line === undefined ? {} : { documentLine: css.line }
  return issues.map(({ detail, offset, load }): ThemeCssIssue => {
    const loads = load ? { load } : {}
    const part =
      offset === undefined ? undefined : parts.findLast((candidate) => candidate.start <= offset)
    if (!part || offset === undefined) return { detail, file: 'theme.koma', ...setting, ...loads }
    const local = offset - part.start
    if (part.piece.kind === 'inline') {
      const line = lineAt(source, cssSourceOffset(part.piece, local) ?? part.piece.range.from)
      return { detail, file: 'theme.koma', line, documentLine: line, ...loads }
    }
    return { detail, file: part.piece.path, line: lineAt(part.text, local), ...setting, ...loads }
  })
}

/**
 * The problems in a theme document's CSS, each where it is written (THM-005), as the app reads
 * the theme: `cssFiles` holds the style sheets its `css:` names, by their path beside it.
 */
export function themeCssIssues(
  source: string,
  cssFiles?: ReadonlyMap<string, string>,
): ThemeCssIssue[] {
  const sheet = deckCssText(readDeckCss(source), cssFiles).css
  if (!sheet.trim()) return []
  try {
    return locateThemeCss(source, cssFiles, compileKomaStyle(sheet, 'theme', 'theme').issues)
  } catch {
    return [{ detail: 'CSS cannot be read; appearance is not applied', file: 'theme.koma' }]
  }
}
