import { elementStyleValue } from '../../core/lang/css/element-style'
import { showsSurface } from '../../core/lang/semantics/elements/surface'

export { showsSurface }

/** One colour value, with no space outside parentheses. */
const ONE_VALUE = /^(?:[^\s(]|\([^)]*\))+$/u

/** Style-derived inputs the renderer uses for a bar's line and a fill's contrasting ink. */
export function styleColours(style: string, classes: readonly string[]): string {
  const out: string[] = []
  const line = elementStyleValue(style, 'border-color')?.trim()
  if (line && ONE_VALUE.test(line)) out.push(`--_koma-box-line:${line}`)
  if (
    classes.includes('fill') &&
    elementStyleValue(style, 'background-color') &&
    !elementStyleValue(style, 'color')
  )
    out.push('--_koma-box-own-fill:1')
  return out.join(';')
}
