/** Preamble blocks retain raw spans independently of interpreted values. */
export interface ScopedBlock {
  from: number
  to: number
  body: { from: number; to: number }
  closed: boolean
  of: 'deck' | 'page'
}
/** Root delimiters accept trailing reserved text without giving it meaning. */
export const YAML_RULE = /^={3,}(?=[ \t\r]|$)[^\n]*$/
export const CSS_RULE = /^:{3,}[ \t]*\r?$/
export const PAGE_RULE = /^\+{3,}(?=[ \t\r]|$)[^\n]*$/
export const PAGE_SETTINGS_RULE = /^-{3,}(?=[ \t\r]|$)[^\n]*$/
const PAGE_CLOSE = PAGE_SETTINGS_RULE

/** Only delimiter context, not CSS interpretation: ignore markers in CSS comments/strings. */
function cssContext(raw: string, state: string): string {
  for (let i = 0; i < raw.length; i++) {
    const c = raw[i],
      next = raw[i + 1]
    if (state === 'comment') {
      if (c === '*' && next === '/') {
        state = ''
        i++
      }
    } else if (state) {
      if (c === '\\') i++
      else if (c === state) state = ''
    } else if (c === '/' && next === '*') {
      state = 'comment'
      i++
    } else if (c === '"' || c === "'") state = c
  }
  if (state && state !== 'comment') {
    const line = raw.replace(/\r$/, '')
    const slashes = /\\*$/.exec(line)?.[0].length ?? 0
    if (slashes % 2 === 0) state = ''
  }
  return state
}

interface YamlContext {
  quote: string
  flow: number
  blockIndent: number | null
}

/** Track quoted scalars and flow collections, not YAML values. */
function yamlContext(raw: string, previous: YamlContext): YamlContext {
  let { quote, flow, blockIndent } = previous
  if (blockIndent !== null) {
    if (/^[ \t]*\r?$/.test(raw) || (/^ */.exec(raw)?.[0].length ?? 0) > blockIndent) return previous
    blockIndent = null
  }
  if (!quote && !flow) {
    const header =
      /^( *)(?:[^#\r\n]*?:[ \t]*|-[ \t]+)(?:[&!][^\s]+[ \t]+)*[|>](?:[+-][1-9]?|[1-9][+-]?)?[ \t]*(?:#.*)?\r?$/.exec(
        raw,
      )
    if (header) return { quote, flow, blockIndent: header[1]?.length ?? 0 }
  }
  let plain = false
  for (let i = 0; i < raw.length; i++) {
    const c = raw[i]
    if (quote === '"') {
      if (c === '\\') i++
      else if (c === '"') {
        quote = ''
        plain = true
      }
    } else if (quote === "'") {
      if (c === "'" && raw[i + 1] === "'") i++
      else if (c === "'") {
        quote = ''
        plain = true
      }
    } else {
      if (c === '#' && (i === 0 || /\s/.test(raw[i - 1] ?? ''))) break
      if (!c || /\s/.test(c)) continue
      if (c === ':' && (!raw[i + 1] || /[\s[{]/.test(raw[i + 1] ?? ''))) {
        plain = false
      } else if (!plain && (c === '"' || c === "'")) {
        quote = c
      } else if (!plain && (c === '[' || c === '{')) {
        flow++
      } else if (flow && c === ',') {
        plain = false
      } else if (flow && (c === ']' || c === '}')) {
        flow--
        plain = true
      } else if (!plain && (c === '&' || c === '!')) {
        // Node properties precede a scalar; they do not make its quote plain text.
        if (c === '!' && raw[i + 1] === '<') {
          const end = raw.indexOf('>', i + 2)
          i = end < 0 ? raw.length : end
        } else {
          while (i + 1 < raw.length && !/[\s[\]{},]/.test(raw[i + 1] ?? '')) i++
        }
      } else if (!(c === '-' && !plain && /\s/.test(raw[i + 1] ?? ''))) {
        plain = true
      }
    }
  }
  return { quote, flow, blockIndent }
}

/** Preserve a quoted marker only if its YAML block really closes before the next page. */
function yamlCloses(
  lines: readonly string[],
  start: number,
  state: YamlContext,
  closing: RegExp,
): boolean {
  for (let i = start + 1; i < lines.length; i++) {
    const raw = lines[i] ?? ''
    if (!state.quote && !state.flow && closing.test(raw)) return true
    // A column-zero YAML document marker is a boundary even inside an
    // unfinished flow/quoted value; do not borrow a later page's close.
    if (PAGE_RULE.test(raw)) return false
    state = yamlContext(raw, state)
  }
  return false
}
/**
 * Recover at a structural boundary outside CSS literals; never consume another page silently.
 * In page settings a column-zero `---` always closes, even inside an unfinished YAML value:
 * the block is kept and its YAML reported, and the page's content after it reads (LANG-020).
 */
export function scopedEnd(
  lines: readonly string[],
  start: number,
  css: boolean,
  pageSettings = false,
): { end: number; closed: boolean } {
  const closing = pageSettings ? PAGE_CLOSE : YAML_RULE
  let cssState = ''
  let yamlState: YamlContext = { quote: '', flow: 0, blockIndent: null }
  for (let end = start + 1; end < lines.length; end++) {
    const raw = lines[end] ?? ''
    if (PAGE_RULE.test(raw)) return { end, closed: false }
    const active = css ? Boolean(cssState) : Boolean(yamlState.quote || yamlState.flow)
    if (pageSettings && closing.test(raw)) return { end, closed: true }
    if (
      css
        ? !active && CSS_RULE.test(raw)
        : closing.test(raw) && (!active || !yamlCloses(lines, end, yamlState, closing))
    )
      return { end, closed: true }
    if (!active && css && YAML_RULE.test(raw)) return { end, closed: false }
    if (css) cssState = cssContext(raw, cssState)
    else yamlState = yamlContext(raw, yamlState)
  }
  return { end: lines.length, closed: false }
}
