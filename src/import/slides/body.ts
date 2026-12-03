/**
 * Line work on slide-tool Markdown that every slide tool shares (IO-016): where code fences are,
 * pages split at `---`, titles, HTML comments, and a page's body made ready for the Markdown
 * translation: code highlights in Koma's form, one-line display math opened onto lines, pictures
 * with a size written as Koma pictures, and HTML and Vue tags left out with their text kept.
 */
import type { Reading } from './reading'

const FENCE = /^ {0,3}(`{3,}|~{3,})(.*)$/

type FenceRole = 'open' | 'inside' | 'close' | undefined

/** Each line's part in a fenced code block: its opening, its body, its closing, or none. */
function fenceRoles(lines: readonly string[]): FenceRole[] {
  let open: string | undefined
  return lines.map((line) => {
    const fence = FENCE.exec(line)
    if (open === undefined) {
      if (!fence?.[1] || (fence[1][0] === '`' && fence[2]?.includes('`'))) return undefined
      open = fence[1]
      return 'open'
    }
    const mark = fence?.[1]
    if (mark && mark[0] === open[0] && mark.length >= open.length && !fence?.[2]?.trim()) {
      open = undefined
      return 'close'
    }
    return 'inside'
  })
}

/** Whether each line is part of a fenced code block, its fence lines included. */
export const fencedLines = (lines: readonly string[]): boolean[] =>
  fenceRoles(lines).map((role) => role !== undefined)

/** The text between lines of `---` outside code, page by page, with each page's first line. */
export function splitAtRules(text: string): { text: string; line: number }[] {
  const lines = text.split('\n')
  const fenced = fencedLines(lines)
  const pages: { text: string; line: number }[] = []
  let from = 0
  lines.forEach((line, at) => {
    if (fenced[at] || !/^---[ \t]*$/.test(line)) return
    pages.push({ text: lines.slice(from, at).join('\n'), line: from })
    from = at + 1
  })
  pages.push({ text: lines.slice(from).join('\n'), line: from })
  return pages
}

/** Text split again before each heading up to `deepest` that does not already start its page. */
export function splitAtHeadings(text: string, deepest: number): string[] {
  const lines = text.split('\n')
  const fenced = fencedLines(lines)
  const pages: string[][] = [[]]
  lines.forEach((line, at) => {
    const heading = fenced[at] ? undefined : headingOf(line)
    const page = pages.at(-1) ?? []
    // A comment alone on its line, such as a Marp directive, belongs to the page it is on.
    const content = (kept: string) => kept.replace(/<!--[\s\S]*?-->/g, '').trim()
    if (heading && heading.level <= deepest && page.some(content)) pages.push([line])
    else page.push(line)
  })
  return pages.map((page) => page.join('\n'))
}

/** An ATX heading's level and text, without closing `#`s. */
function headingOf(line: string): { level: number; text: string } | undefined {
  const match = /^ {0,3}(#{1,6})(?:[ \t]+(.*?))?(?:[ \t]+#+)?[ \t]*$/.exec(line)
  return match?.[1] ? { level: match[1].length, text: match[2] ?? '' } : undefined
}

/** The page's first line when it is a heading up to `deepest`: the title, and the text after it. */
export function takeTitle(text: string, deepest: number): { title?: string; rest: string } {
  const lines = text.split('\n')
  const first = lines.findIndex((line) => line.trim() !== '')
  const heading = first < 0 ? undefined : headingOf(lines[first] ?? '')
  if (!heading || heading.level > deepest) return { rest: text }
  return { title: heading.text, rest: lines.slice(first + 1).join('\n') }
}

export interface Comment {
  readonly body: string
  /** Whether only blank lines and other comments follow it on its page. */
  readonly trailing: boolean
}

/** A comment being read over lines, and what a line holds outside comments. */
interface CommentScan {
  open: string[] | undefined
  readonly closed: string[]
}

/** The text of `line` outside comments; comments that end on it go to `scan.closed`. */
function outsideComments(line: string, scan: CommentScan): { text: string; touched: boolean } {
  let rest = line
  let text = ''
  let touched = scan.open !== undefined
  while (rest) {
    const mark = scan.open ? rest.indexOf('-->') : rest.indexOf('<!--')
    if (mark < 0) {
      if (scan.open) scan.open.push(rest)
      else text += rest
      break
    }
    if (scan.open) {
      scan.open.push(rest.slice(0, mark))
      scan.closed.push(scan.open.join('\n').trim())
      scan.open = undefined
      rest = rest.slice(mark + 3)
    } else {
      touched = true
      text += rest.slice(0, mark)
      scan.open = []
      rest = rest.slice(mark + 4)
    }
  }
  return { text, touched }
}

/** Takes the HTML comments out of a page's text, outside code; a line left empty goes too. */
export function takeComments(text: string): { text: string; comments: Comment[] } {
  const lines = text.split('\n')
  const fenced = fencedLines(lines)
  const kept: string[] = []
  const found: { body: string; at: number }[] = []
  const scan: CommentScan = { open: undefined, closed: [] }
  for (const [index, line] of lines.entries()) {
    if (fenced[index] && !scan.open) {
      kept.push(line)
      continue
    }
    const outside = outsideComments(line, scan)
    for (const body of scan.closed.splice(0)) found.push({ body, at: kept.length })
    if (!outside.touched) kept.push(line)
    else if (outside.text.trim()) kept.push(outside.text.trimEnd())
  }
  if (scan.open) found.push({ body: scan.open.join('\n').trim(), at: kept.length })
  const lastText = kept.findLastIndex((line) => line.trim() !== '') + 1
  return {
    text: kept.join('\n'),
    comments: found.map(({ body, at }) => ({ body, trailing: at >= lastText })),
  }
}

/** A code fence's info string in Koma's form (CODE-001): a language, then `{2,4-5}`. */
function codeInfo(info: string, reading: Reading): string {
  const text = info.trim()
  if (text.startsWith('{')) {
    // Pandoc's attributes (`{.python code-line-numbers="1-2"}`), or a cell Quarto runs (`{python}`).
    const inner = text.replace(/^\{|\}$/g, '').trim()
    const language = /^\.?([\w+#-]+)/.exec(inner)?.[1] ?? ''
    if (!inner.startsWith('.') && language) reading.warn('code-cell', { language })
    const lines = /code-line-numbers="([^"]*)"/.exec(inner)?.[1]
    const rest = inner
      .replace(/^\.?[\w+#-]+/, '')
      .replace(/code-line-numbers="[^"]*"/, '')
      .trim()
    if (rest) reading.warn('code-attributes', { attributes: rest })
    return [language, highlight(lines, reading)].filter(Boolean).join(' ')
  }
  const [, language = '', after = ''] = /^([^\s{]*)\s*(.*)$/.exec(text) ?? []
  const braces = [...after.matchAll(/\{([^}]*)\}/g)].map((match) => match[1] ?? '')
  const other = after.replace(/\{[^}]*\}/g, '').trim()
  if (other) reading.warn('code-option', { option: other })
  const ranges = braces.find((brace) => /^[\d\s,|-]*$/.test(brace) || /^(?:\*|all)$/.test(brace))
  for (const brace of braces)
    if (brace !== ranges) reading.warn('code-option', { option: `{${brace}}` })
  return [language, highlight(ranges, reading)].filter(Boolean).join(' ')
}

/** Highlighted lines as Koma writes them; steps through several sets are not carried. */
function highlight(ranges: string | undefined, reading: Reading): string {
  const text = ranges?.replace(/\s+/g, '')
  if (!text || /^(?:\*|all|true|false)$/.test(text)) return ''
  if (text.includes('|')) {
    reading.warn('code-steps')
    return ''
  }
  return /^\d+(?:-\d+)?(?:,\d+(?:-\d+)?)*$/.test(text) ? `{${text}}` : ''
}

const MARP_FILTER =
  /^(?:blur|brightness|contrast|drop-shadow|grayscale|hue-rotate|invert|opacity|saturate|sepia)(?::.*)?$/
const MARP_PLACE =
  /^(?:bg|left|right|fit|contain|cover|auto|vertical|\d+(?:\.\d+)?%|(?:left|right):\d+%)$/

/** A length Koma takes for a picture, in px or %; undefined for any other unit. */
function length(value: string): string | undefined {
  const match = /^(\d+(?:\.\d+)?)(px|%)?$/.exec(value.replace(/^"|"$/g, ''))
  return match ? `${match[1]}${match[2] ?? 'px'}` : undefined
}

const quoted = (value: string) => `"${value.replace(/["\\]/g, '\\$&')}"`

const IMAGE = /!\[([^\]\n]*)\]\(([^)\s]+)(?:\s+"[^"\n]*")?\)(\{[^}\n]*\})?/g

interface Picture {
  readonly words: string[]
  readonly size: { w?: string; h?: string }
}

/** Reads one word of a Marp picture's alt text into `into`; false for an ordinary word. */
function marpWord(word: string, into: Picture, reading: Reading): boolean {
  const [key = '', value = ''] = word.split(/:(.*)/s)
  if (/^(?:w|width|h|height)$/.test(key) && value) {
    const written = length(value)
    if (written) into.size[key[0] === 'w' ? 'w' : 'h'] = written
    else reading.warn('picture-size', { size: word })
  } else if (MARP_FILTER.test(word)) reading.warn('picture-filter', { filter: word })
  else if (word === 'bg') reading.warn('picture-background')
  else return MARP_PLACE.test(word)
  return true
}

/** One picture's alt text and size, with Marp's keywords and Pandoc's attributes read. */
function picture(alt: string, attrs: string | undefined, reading: Reading) {
  const read: Picture = { words: [], size: {} }
  for (const word of alt.split(/\s+/).filter(Boolean))
    if (reading.format !== 'marp' || !marpWord(word, read, reading)) read.words.push(word)
  const inner = attrs?.slice(1, -1) ?? ''
  for (const [, key = '', value = ''] of inner.matchAll(/([\w-]+)=("[^"]*"|\S+)/g)) {
    const written = /^(?:width|height)$/.test(key) ? length(value) : undefined
    if (written) read.size[key[0] === 'w' ? 'w' : 'h'] = written
    else reading.warn('picture-attribute', { attribute: `${key}=${value}` })
  }
  for (const [, name = ''] of inner.matchAll(/(?:^|\s)\.([\w-]+)/g))
    reading.warn('picture-class', { name })
  return { alt: read.words.join(' '), size: read.size }
}

/** Pictures: each linked, not carried (IO-012); one alone on its line with a size is Koma's. */
function pictures(line: string, reading: Reading): string {
  const alone = new RegExp(`^\\s*${IMAGE.source}\\s*$`).test(line)
  return line.replace(IMAGE, (_, alt: string, src: string, attrs: string | undefined) => {
    reading.warn('picture-linked', { path: src })
    const read = picture(alt, attrs, reading)
    const { w, h } = read.size
    if (alone && (w || h)) {
      const size = [w && `w=${w}`, h && `h=${h}`].filter(Boolean).join(' ')
      return `\n${reading.keep(`[image ${size} src=${quoted(src)} alt=${quoted(read.alt)}:]`)}\n`
    }
    if (w || h) reading.warn('inline-picture-size', { path: src })
    return `![${read.alt}](${src})`
  })
}

const TAG_LINE = /^(?:<\/?[A-Za-z][\w.:-]*(?:\s[^<>]*)?\/?>\s*)+$/
const TAG_OPENING = /^<[A-Za-z][\w.:-]*(?:\s[^<>]*)?$/
// A style sheet or script, even one written on a single line with its rules (IO-016).
const BLOCK_OPENING = /^<(?:style|script)(?:[\s>]|$)/i

/** An `<img>` tag as a Markdown picture with its size, for `pictures`. */
function imgPicture(tag: string, reading: Reading): string[] {
  const attr = (key: string) => new RegExp(`\\b${key}="([^"]*)"`).exec(tag)?.[1]
  const src = attr('src')
  if (!src) return []
  const size = ['width', 'height'].flatMap((key) => (attr(key) ? [`${key}=${attr(key)}`] : []))
  return pictures(`![${attr('alt') ?? ''}](${src}){${size.join(' ')}}`, reading).split('\n')
}

function leftOut(name: string, tag: string, reading: Reading): void {
  const vue = /^[A-Z]|^v-|-/.test(name) || /\s(?:v-[\w-]+|[:@][\w-]+)/.test(tag)
  reading.warn(vue ? 'vue-component' : 'html-element-text', { name })
}

/** The tag starting on line `at`, over the lines its attributes take, and its last line. */
function wholeTag(lines: readonly string[], at: number): { tag: string; end: number } {
  let tag = lines[at]?.trim() ?? ''
  let end = at
  if (TAG_OPENING.test(tag))
    while (end + 1 < lines.length && !tag.includes('>')) tag += ` ${lines[++end]?.trim()}`
  return { tag, end }
}

/** Lines that are only HTML or Vue tags are left out and said; the text between them stays. */
function tags(lines: readonly string[], reading: Reading): string[] {
  const fenced = fencedLines(lines)
  const out: string[] = []
  for (let at = 0; at < lines.length; at++) {
    const line = lines[at] ?? ''
    const text = line.trim()
    if (
      fenced[at] ||
      !(TAG_LINE.test(text) || TAG_OPENING.test(text) || BLOCK_OPENING.test(text))
    ) {
      out.push(line)
      continue
    }
    const name = /^<\/?([A-Za-z][\w.:-]*)/.exec(text)?.[1] ?? ''
    const lower = name.toLowerCase()
    const { tag, end } = wholeTag(lines, at)
    at = end
    if ((lower === 'style' || lower === 'script') && !text.startsWith('</')) {
      // The block's own lines, CSS or script, go with it.
      at = lines.findIndex((later, index) => index >= end && later.includes(`</${lower}`))
      if (at < 0) at = lines.length
      reading.warn(lower === 'style' ? 'custom-css' : 'script')
    } else if (lower === 'img') out.push(...imgPicture(tag, reading))
    else leftOut(name, tag, reading)
  }
  return out
}

/** A page's body made ready for the Markdown translation. */
export function prepareBody(text: string, reading: Reading): string {
  const lines = text.split('\n')
  const roles = fenceRoles(lines)
  const ready = lines.map((line, at) => {
    const role = roles[at]
    if (role === 'open') {
      const [, mark = ''] = FENCE.exec(line) ?? []
      const indent = line.slice(0, line.indexOf(mark))
      return `${indent}${mark}${codeInfo(line.slice(indent.length + mark.length), reading)}`
    }
    if (role) return line
    const math = /^(\s*)\$\$(.+)\$\$\s*$/.exec(line)
    if (math) return `${math[1]}$$\n${math[1]}${(math[2] ?? '').trim()}\n${math[1]}$$`
    return pictures(line, reading)
  })
  return collapseBlank(tags(ready.join('\n').split('\n'), reading)).join('\n')
}

/** Runs of blank lines outside code as one, so leaving out a line leaves no gap. */
function collapseBlank(lines: readonly string[]): string[] {
  const fenced = fencedLines(lines)
  return lines.filter(
    (line, at) =>
      fenced[at] ||
      line.trim() !== '' ||
      at === 0 ||
      (lines[at - 1] ?? '').trim() !== '' ||
      fenced[at - 1],
  )
}
