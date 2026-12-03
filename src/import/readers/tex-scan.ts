/**
 * LaTeX source read as text, never run as a program (IO-017): its comments, brace groups,
 * optional arguments, overlay specifications, commands and environments, found by counting
 * characters. Nothing is expanded, defined or opened; how deep groups nest is capped, so a file
 * nested past the cap is refused rather than read without end (IO-020).
 */
import { ImportError } from '../ir'

/** How deep braces and environments may nest in a Beamer file (IO-020). */
const TEX_DEPTH_LIMIT = 64

const tooDeep = () =>
  new ImportError('unreadable', `the file nests deeper than ${TEX_DEPTH_LIMIT} groups`)

/** Counts the nesting of what a reader takes apart; refuses a file past the cap. */
export class Depth {
  #level = 0
  enter(): void {
    if (++this.#level > TEX_DEPTH_LIMIT) throw tooDeep()
  }
  leave(): void {
    this.#level--
  }
}

const VERBATIM = /\\begin\{(verbatim\*?|Verbatim|semiverbatim|lstlisting|minted)\}/

/**
 * The source without its comments: from an unescaped `%` to the end of its line. A line that
 * held only a comment is left out, so it does not break a paragraph; verbatim text is kept.
 */
export function stripComments(source: string): string {
  const out: string[] = []
  let verbatim: string | undefined
  for (const line of source.split('\n')) {
    if (verbatim) {
      out.push(line)
      if (line.includes(`\\end{${verbatim}}`)) verbatim = undefined
      continue
    }
    let cut = line.length
    for (let at = 0; at < line.length; at++) {
      if (line[at] === '\\') at++
      else if (line[at] === '%') {
        cut = at
        break
      }
    }
    const kept = line.slice(0, cut)
    if (cut < line.length && !kept.trim()) continue
    out.push(kept)
    const opened = VERBATIM.exec(kept)
    if (opened?.[1] && !kept.slice(opened.index).includes(`\\end{${opened[1]}}`))
      verbatim = opened[1]
  }
  return out.join('\n')
}

export interface Span {
  /** The text between the delimiters. */
  readonly body: string
  /** The index just after the closing delimiter. */
  readonly end: number
}

/** The index of the first character at or after `at` that is not white space. */
export function skipSpace(source: string, at: number): number {
  let index = at
  while (index < source.length && /\s/.test(source[index] ?? '')) index++
  return index
}

/** The brace group starting at `at`, or undefined when none starts there. Unclosed runs to the end. */
export function group(source: string, at: number): Span | undefined {
  if (source[at] !== '{') return undefined
  let depth = 0
  for (let index = at; index < source.length; index++) {
    const char = source[index]
    if (char === '\\') index++
    else if (char === '{') {
      if (++depth > TEX_DEPTH_LIMIT) throw tooDeep()
    } else if (char === '}' && --depth === 0)
      return { body: source.slice(at + 1, index), end: index + 1 }
  }
  return { body: source.slice(at + 1), end: source.length }
}

/** The bracketed optional argument at `at`, or undefined; brackets inside braces do not count. */
function bracket(source: string, at: number): Span | undefined {
  if (source[at] !== '[') return undefined
  for (let index = at + 1; index < source.length; index++) {
    const char = source[index]
    if (char === '\\') index++
    else if (char === '{') index = (group(source, index)?.end ?? index + 1) - 1
    else if (char === ']') return { body: source.slice(at + 1, index), end: index + 1 }
  }
  return undefined
}

/** A Beamer overlay specification (`<2->`) at `at`, or undefined. */
function overlay(source: string, at: number): Span | undefined {
  const match = /^<([^<>\n]{0,40})>/.exec(source.slice(at, at + 44))
  return match ? { body: match[1] ?? '', end: at + match[0].length } : undefined
}

/** The command at `at` (a backslash): its name, without the star, and where it ends. */
export function command(source: string, at: number): { name: string; star: boolean; end: number } {
  const letters = /^[A-Za-z@]+/.exec(source.slice(at + 1, at + 65))
  if (!letters)
    return { name: source[at + 1] ?? '', star: false, end: Math.min(at + 2, source.length) }
  let end = at + 1 + letters[0].length
  const star = source[end] === '*'
  if (star) end++
  return { name: letters[0], star, end }
}

/**
 * After a command at `end`: the stars, overlays and optional arguments it takes, then up to
 * `count` brace groups. What is missing is left out.
 */
export function argumentsAt(
  source: string,
  end: number,
  count: number,
): { options: string[]; overlays: string[]; groups: string[]; end: number } {
  const options: string[] = []
  const overlays: string[] = []
  const groups: string[] = []
  let at = end
  for (;;) {
    const next = skipSpace(source, at)
    const spec = overlay(source, next)
    const option = spec ? undefined : bracket(source, next)
    const arg = spec || option || groups.length >= count ? undefined : group(source, next)
    if (spec) overlays.push(spec.body)
    else if (option) options.push(option.body)
    else if (arg) groups.push(arg.body)
    else return { options, overlays, groups, end: at }
    at = (spec ?? option ?? arg)?.end ?? next
  }
}

/** The body of the environment `name` opened just before `at`, to its matching `\end{name}`. */
export function environment(source: string, at: number, name: string, verbatim = false): Span {
  const open = `\\begin{${name}}`
  const close = `\\end{${name}}`
  let depth = 1
  let index = at
  for (;;) {
    const ending = source.indexOf(close, index)
    if (ending < 0) return { body: source.slice(at), end: source.length }
    const nested = verbatim ? -1 : source.indexOf(open, index)
    if (nested >= 0 && nested < ending) {
      if (++depth > TEX_DEPTH_LIMIT) throw tooDeep()
      index = nested + open.length
      continue
    }
    if (--depth === 0) return { body: source.slice(at, ending), end: ending + close.length }
    index = ending + close.length
  }
}

/**
 * Splits `source` at each top-level occurrence of the command `name` (`item`, `column`), outside
 * brace groups and nested environments; the text before the first is returned apart.
 */
export function splitAt(source: string, name: string): { before: string; parts: string[] } {
  const marks: number[] = []
  let depth = 0
  for (let index = 0; index < source.length; index++) {
    const char = source[index]
    if (char === '{') {
      index = (group(source, index)?.end ?? index + 1) - 1
      continue
    }
    if (char !== '\\') continue
    const { name: found, end } = command(source, index)
    if (found === 'begin') depth++
    else if (found === 'end') depth--
    else if (found === name && depth === 0) marks.push(index)
    index = end - 1
  }
  const parts = marks.map((start, at) =>
    source.slice(start + name.length + 1, marks[at + 1] ?? source.length),
  )
  return { before: source.slice(0, marks[0] ?? source.length), parts }
}
