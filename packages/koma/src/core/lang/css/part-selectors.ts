/**
 * Markdown names in CSS that select nothing (LANG-038): `ul { … }`, `box > li`, `strong`. The rule
 * is left out, and the reader says it with `part-selector-unmatched`, a warning naming a form that
 * selects the part, so a rule never quietly has no effect.
 */
import * as css from 'css-tree'
import type { Finding } from '../core'
import { parseKomaCss } from './css-syntax'
import { cssSourceOffset, type DeckCss } from './deck-css'
import { selectorMembers, unmatchedPartName } from './style-selector'

/** Each rule in a style sheet that names a Markdown part in a form that selects nothing. */
function unmatchedPartRules(
  sheet: string,
): { name: string; selector: string; from: number; to: number }[] {
  let tree: css.CssNode
  try {
    tree = parseKomaCss(sheet, { positions: true, parseValue: false, parseCustomProperty: false })
  } catch {
    return []
  }
  const found: { name: string; selector: string; from: number; to: number }[] = []
  css.walk(tree, {
    visit: 'Rule',
    enter(node) {
      if (this.atrule && /keyframes$/i.test(this.atrule.name)) return
      const loc = node.prelude.loc
      if (!loc) return
      const text = sheet.slice(loc.start.offset, loc.end.offset)
      for (const member of selectorMembers(text)) {
        const name = unmatchedPartName(member)
        if (name === undefined) continue
        found.push({
          name,
          selector: member.trim(),
          from: loc.start.offset,
          to: loc.end.offset,
        })
        break
      }
    },
  })
  return found
}

/**
 * The deck's rules that name a Markdown part in a form that selects nothing (LANG-038): at the
 * selector in its own CSS, on its `css:` line for a CSS file it names. Files `files` does not
 * hold are not read.
 */
export function unmatchedPartSelectors(
  source: string,
  deckCss: DeckCss,
  files?: ReadonlyMap<string, string>,
): Finding[] {
  const lineOf = (offset: number) => source.slice(0, offset).split('\n').length
  return deckCss.pieces.flatMap((piece): Finding[] => {
    if (piece.kind === 'inline')
      return unmatchedPartRules(piece.css).map((rule) => {
        const from = cssSourceOffset(piece, rule.from)
        const to = cssSourceOffset(piece, rule.to)
        return {
          level: 'warning',
          code: 'part-selector-unmatched',
          line: lineOf(from ?? piece.range.from),
          detail: `${rule.name} in ${rule.selector}`,
          ...(from !== undefined && to !== undefined ? { range: { from, to } } : {}),
        }
      })
    const text = files?.get(piece.path)
    if (text === undefined) return []
    return unmatchedPartRules(text).map((rule) => ({
      level: 'warning',
      code: 'part-selector-unmatched',
      ...(deckCss.line === undefined ? {} : { line: deckCss.line }),
      detail: `${rule.name} in ${rule.selector} in ${piece.path}`,
    }))
  })
}
