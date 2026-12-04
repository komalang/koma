/** Inline HTML in a box's text, which is read as text (LANG-011). */

import { ALNUM, URL_TAIL } from './markdown-marks'

/** Inline HTML is text (LANG-011): find its runs so Markdown inside them is not read. */
export function inlineStyles(text: string): { opaque: { from: number; to: number }[] } {
  const opaque: { from: number; to: number }[] = []
  if (!text.includes('<')) return { opaque }
  let i = 0
  let bracketEnd = -1
  let linkEnd = -1
  // The ordinary inline reader has to find closing dollar marks too. Index them once here so
  // incomplete math does not add another repeated suffix scan to a long editing buffer.
  const mathEnds = text.includes('$') ? new Int32Array(text.length) : undefined
  if (mathEnds) {
    let next = -1
    for (let at = text.length - 1; at >= 0; at--) {
      mathEnds[at] = next
      if (
        text[at] === '$' &&
        text[at - 1] !== '\\' &&
        !/\s/.test(text[at - 1] ?? '') &&
        !/[0-9]/.test(text[at + 1] ?? '')
      )
        next = at
    }
  }
  while (i < text.length) {
    const c = text[i] ?? ''
    if (c === '\\' && /[\\`*_~$[\]<>#!|{}()+/-]/.test(text[i + 1] ?? '')) {
      i += 2
      continue
    }
    if (c === '`') {
      const end = text.indexOf('`', i + 1)
      if (end > i + 1) {
        i = end + 1
        continue
      }
    }
    if (c === '$') {
      const after = text[i + 1]
      const end = after && !/\s/.test(after) && after !== '$' ? (mathEnds?.[i] ?? -1) : -1
      if (end > i) {
        i = end + 1
        continue
      }
    }
    if (c === '[') {
      if (bracketEnd <= i) {
        bracketEnd = text.indexOf(']', i + 1)
        if (bracketEnd < 0) bracketEnd = text.length
        linkEnd = -1
        if (text[bracketEnd + 1] === '(') {
          const end = text.indexOf(')', bracketEnd + 2)
          if (end > bracketEnd + 2 && !/\s/.test(text.slice(bracketEnd + 2, end))) linkEnd = end
        }
      }
      if (bracketEnd > i + 1 && linkEnd >= 0) {
        i = linkEnd + 1
        continue
      }
    }
    if (c === 'h' && text.startsWith('http', i) && !ALNUM.test(text[i - 1] ?? '')) {
      const url = URL_TAIL.exec(text.slice(i))
      if (url) {
        i += url[0].length
        continue
      }
    }
    if (c !== '<') {
      i++
      continue
    }
    const literalEnd = text.startsWith('<!--', i)
      ? '-->'
      : text.startsWith('<![CDATA[', i)
        ? ']]>'
        : undefined
    if (literalEnd) {
      const found = text.indexOf(literalEnd, i + 4)
      const end = found < 0 ? text.length : found + literalEnd.length
      opaque.push({ from: i, to: end })
      i = end
      continue
    }
    const angle = text.startsWith('<http', i) ? /^<https?:\/\/[^>\s]+>/.exec(text.slice(i)) : null
    if (angle) {
      i += angle[0].length
      continue
    }
    // A different HTML tag is literal, including its matching close. It must never consume
    // the close of a supported surrounding style or expose its contents as a partial match.
    const unknown = /^<([A-Za-z][A-Za-z0-9:-]*)(?=[\s/>])/.exec(text.slice(i))?.[1]
    if (unknown) {
      const end = tagEnd(text, i + unknown.length + 1)
      if (end < 0) {
        opaque.push({ from: i, to: text.length })
        break
      }
      if (/\/\s*$/.test(text.slice(i, end)) || VOID_TAGS.has(unknown.toLowerCase())) {
        opaque.push({ from: i, to: end + 1 })
        i = end + 1
        continue
      }
      const close = opaqueEnd(text, end + 1, unknown, mathEnds)
      if (close < 0) {
        opaque.push({ from: i, to: text.length })
        break
      }
      opaque.push({ from: i, to: close })
      i = close
      continue
    }
    i++
  }
  return { opaque }
}

/** Skip an unsupported literal tag and its same-named nested tags without interpreting them. */
const VOID_TAGS = new Set([
  'area',
  'base',
  'br',
  'col',
  'embed',
  'hr',
  'img',
  'input',
  'link',
  'meta',
  'param',
  'source',
  'track',
  'wbr',
])

function opaqueEnd(text: string, from: number, kind: string, mathEnds?: Int32Array): number {
  const closing = `</${kind}>`
  let depth = 1
  let at = from
  let bracketEnd = -1
  let linkEnd = -1
  while (at < text.length) {
    const c = text[at] ?? ''
    if (c === '\\' && /[\\`*_~$[\]<>#!|{}()+/-]/.test(text[at + 1] ?? '')) {
      at += 2
      continue
    }
    if (c === '`') {
      const end = text.indexOf('`', at + 1)
      if (end > at + 1) {
        at = end + 1
        continue
      }
    }
    if (c === '$') {
      const after = text[at + 1]
      const end = after && !/\s/.test(after) && after !== '$' ? (mathEnds?.[at] ?? -1) : -1
      if (end > at) {
        at = end + 1
        continue
      }
    }
    if (c === '[') {
      if (bracketEnd <= at) {
        bracketEnd = text.indexOf(']', at + 1)
        if (bracketEnd < 0) bracketEnd = text.length
        linkEnd = -1
        if (text[bracketEnd + 1] === '(') {
          const end = text.indexOf(')', bracketEnd + 2)
          if (end > bracketEnd + 2 && !/\s/.test(text.slice(bracketEnd + 2, end))) linkEnd = end
        }
      }
      if (bracketEnd > at + 1 && linkEnd >= 0) {
        at = linkEnd + 1
        continue
      }
    }
    if (c === 'h' && text.startsWith('http', at) && !ALNUM.test(text[at - 1] ?? '')) {
      const url = URL_TAIL.exec(text.slice(at))
      if (url) {
        at += url[0].length
        continue
      }
    }
    if (c !== '<') {
      at++
      continue
    }
    const angle = text.startsWith('<http', at) ? /^<https?:\/\/[^>\s]+>/.exec(text.slice(at)) : null
    if (angle) {
      at += angle[0].length
      continue
    }
    if (text.startsWith(closing, at)) {
      depth--
      at += closing.length
      if (depth === 0) return at
    } else if (text.startsWith(`<${kind}`, at) && /[\s/>]/.test(text[at + kind.length + 1] ?? '')) {
      const end = tagEnd(text, at + kind.length + 1)
      if (end < 0) return -1
      if (!/\/\s*$/.test(text.slice(at, end))) depth++
      at = end + 1
    } else at++
  }
  return -1
}

/** Find the end of a literal HTML-looking tag without treating quoted `>` as its end. */
function tagEnd(text: string, from: number): number {
  let quote = ''
  for (let at = from; at < text.length; at++) {
    const c = text[at] ?? ''
    if (quote) {
      if (c === quote) quote = ''
    } else if (c === '"' || c === "'") quote = c
    else if (c === '>') return at
  }
  return -1
}
