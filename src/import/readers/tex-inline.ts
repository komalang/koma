/**
 * Text inside a Beamer frame as runs (IO-017): the marks Koma writes (bold, italic, underline,
 * strikethrough, code, math, links), the characters LaTeX spells with commands, and everything
 * else kept as its text or left out with a warning. No macro is expanded and no file is read.
 */
import type { ImportedRun, ImportedText } from '../ir'
import { quote, RunBuilder, safeLink, trimText, type Warnings } from './common'
import {
  ACCENTS,
  LAYOUT,
  MARKED,
  OVERLAYS,
  PLAIN,
  PROGRAM,
  SWITCHES,
  SYMBOLS,
  skipProgram,
} from './tex-commands'
import { argumentsAt, command, type Depth, group, skipSpace } from './tex-scan'

type Marks = Omit<ImportedRun, 'text'>

export interface TexReading {
  readonly warner: Warnings
  readonly depth: Depth
}

/** What `\verb|…|` shows, with where it ends. */
function verb(source: string, end: number): { text: string; end: number } {
  const delimiter = source[end]
  if (!delimiter || /[\s*A-Za-z]/.test(delimiter)) return { text: '', end }
  const close = source.indexOf(delimiter, end + 1)
  const stop = close < 0 || source.slice(end + 1, close).includes('\n') ? end + 1 : close
  return { text: source.slice(end + 1, stop), end: stop + 1 }
}

/** The math that opens at `at` (`$`, `$$`, `\(`, `\[`), or undefined. */
export function mathAt(source: string, at: number): { tex: string; end: number } | undefined {
  const pairs: [string, string][] = [
    ['$$', '$$'],
    ['\\[', '\\]'],
    ['\\(', '\\)'],
    ['$', '$'],
  ]
  for (const [open, close] of pairs) {
    if (!source.startsWith(open, at)) continue
    let index = at + open.length
    for (;;) {
      const found = source.indexOf(close, index)
      if (found < 0) return undefined
      if (source[found - 1] === '\\' && close === '$') {
        index = found + 1
        continue
      }
      return { tex: source.slice(at + open.length, found).trim(), end: found + close.length }
    }
  }
  return undefined
}

/** Text as runs: `source` read with `marks` applied, white space collapsed. */
export function inlineText(source: string, reading: TexReading, marks: Marks = {}): ImportedText {
  const out = new RunBuilder()
  appendText(source, reading, marks, out)
  return trimText(out.runs)
}

/** Text as plain characters: its marks dropped, math kept between `$`. */
export function plainText(source: string, reading: TexReading): string {
  return inlineText(source, reading)
    .map((run) => (run.math ? `$${run.text}$` : run.text))
    .join('')
}

function appendText(source: string, reading: TexReading, marks: Marks, out: RunBuilder): void {
  reading.depth.enter()
  const { warner } = reading
  let current = marks
  let text = ''
  const flush = () => {
    out.add(text, current)
    text = ''
  }
  let at = 0
  while (at < source.length) {
    const char = source[at] ?? ''
    const math = char === '$' || source.startsWith('\\(', at) || source.startsWith('\\[', at)
    const found = math ? mathAt(source, at) : undefined
    if (found) {
      flush()
      out.add(found.tex, { ...current, math: true })
      at = found.end
    } else if (char === '\\') {
      const { name, end } = command(source, at)
      at = end
      if (name in SYMBOLS) {
        text += SYMBOLS[name]
        if (name === '\\') at = argumentsAt(source, at, 0).end
        if (/^[A-Za-z]/.test(name) && source[at] === ' ' && !SYMBOLS[name]?.trim()) at++
      } else if (/^[&%$#_{}]$/.test(name)) text += name
      else if (name in ACCENTS) {
        const next = skipSpace(source, at)
        const arg = group(source, next)
        const base = arg ? arg.body.replace(/^\\/, '') : (source[next] ?? '')
        text += `${base.slice(0, 1)}${ACCENTS[name]}${base.slice(1)}`.normalize('NFC')
        at = arg ? arg.end : next + 1
      } else if (name === 'verb') {
        const shown = verb(source, at)
        flush()
        out.add(shown.text, { ...current, code: true })
        at = shown.end
      } else if (name in SWITCHES) {
        flush()
        current = { ...current, ...SWITCHES[name] }
      } else if (name === 'tt' || name === 'ttfamily') {
        flush()
        current = { ...current, code: true }
      } else {
        flush()
        at = special(source, name, at, reading, current, out)
      }
    } else if (char === '{') {
      const inner = group(source, at)
      flush()
      appendText(inner?.body ?? '', reading, current, out)
      at = inner?.end ?? at + 1
    } else if (char === '}') at++
    else if (char === '~') {
      text += '\u00a0'
      at++
    } else if (source.startsWith('---', at)) {
      text += '—'
      at += 3
    } else if (source.startsWith('--', at)) {
      text += '–'
      at += 2
    } else if (source.startsWith('``', at)) {
      text += '“'
      at += 2
    } else if (source.startsWith("''", at)) {
      text += '”'
      at += 2
    } else if (char === '`') {
      text += '‘'
      at++
    } else if (char === '&') {
      text += ' '
      at++
      warner.add('tex-alignment-mark')
    } else if (/\s/.test(char)) {
      text += ' '
      at = skipSpace(source, at)
    } else {
      text += char
      at++
    }
  }
  flush()
  reading.depth.leave()
}

/** A command with arguments, or one the reader does not know: where it ends. */
function special(
  source: string,
  name: string,
  end: number,
  reading: TexReading,
  marks: Marks,
  out: RunBuilder,
): number {
  const { warner } = reading
  const take = (count: number) => argumentsAt(source, end, count)
  if (name in MARKED) {
    const args = take(1)
    appendText(args.groups[0] ?? '', reading, { ...marks, ...MARKED[name] }, out)
    return args.end
  }
  if (PLAIN.has(name)) {
    const args = take(1)
    appendText(args.groups[0] ?? '', reading, marks, out)
    return args.end
  }
  if (name === 'texttt' || name === 'path') {
    const args = take(1)
    out.add(plainText(args.groups[0] ?? '', reading), { ...marks, code: true })
    return args.end
  }
  if (name === 'href' || name === 'url' || name === 'nolinkurl') {
    const args = take(name === 'href' ? 2 : 1)
    const target = args.groups[0] ?? ''
    const link = name === 'nolinkurl' ? undefined : safeLink(target)
    if (!link && name !== 'nolinkurl') warner.add('link-not-carried', { target: quote(target) })
    const shown = name === 'href' ? (args.groups[1] ?? '') : target
    if (name === 'href') appendText(shown, reading, link ? { ...marks, link } : marks, out)
    else out.add(shown, link ? { ...marks, link } : marks)
    return args.end
  }
  if (name in LAYOUT) return take(LAYOUT[name] ?? 0).end
  if (name in OVERLAYS) {
    const [count, keep] = OVERLAYS[name] ?? [0, -1]
    const args = take(count)
    warner.add('beamer-overlays')
    if (keep >= 0) appendText(args.groups[keep] ?? '', reading, marks, out)
    return args.end
  }
  if (name === 'textcolor' || name === 'colorbox' || name === 'color' || name === 'fcolorbox') {
    const count = { textcolor: 2, colorbox: 2, color: 1, fcolorbox: 3 }[name]
    const args = take(count)
    warner.add('tex-text-colours')
    if (count > 1) appendText(args.groups[count - 1] ?? '', reading, marks, out)
    return args.end
  }
  if (name === 'multicolumn') {
    const args = take(3)
    warner.add('tex-multicolumn')
    appendText(args.groups[2] ?? '', reading, marks, out)
    return args.end
  }
  if (name === 'footnote' || name === 'cite' || name === 'ref' || name === 'eqref') {
    const args = take(1)
    warner.add('tex-not-carried', { command: name })
    return args.end
  }
  if (PROGRAM.has(name)) {
    warner.add('tex-not-run', { command: name })
    return skipProgram(source, name, end)
  }
  const args = take(1)
  const [kept] = args.groups
  if (kept === undefined) warner.add('tex-command', { command: quote(name) })
  else {
    warner.add('tex-command-text', { command: quote(name) })
    appendText(kept, reading, marks, out)
  }
  return args.end
}
