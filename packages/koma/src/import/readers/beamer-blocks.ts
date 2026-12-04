/**
 * The body of a Beamer frame as imported elements (IO-017): paragraphs, itemize and enumerate
 * lists, columns, display math, code, tables and pictures, with the frame's title, subtitle and
 * notes collected beside them. A picture is kept as a link only when its path stays inside the
 * document's folder; the reader never opens it.
 */
import type {
  ImportedColumn,
  ImportedElement,
  ImportedList,
  ImportedListItem,
  ImportedText,
} from '../ir'
import { hasText, linkedPicture, notesText, quote, safePicturePath } from './common'
import { PROGRAM, skipProgram } from './tex-commands'
import { inlineText, mathAt, type TexReading } from './tex-inline'
import { argumentsAt, command, environment, group, skipSpace, splitAt } from './tex-scan'

/** What a frame's body names besides its elements. */
export interface FrameParts {
  title?: ImportedText
  subtitle?: ImportedText
  /** Whether the frame shows the title page (`\titlepage`). */
  cover?: boolean
  readonly notes: string[]
}

const MATH: Record<string, string | undefined> = {
  equation: undefined,
  displaymath: undefined,
  math: undefined,
  multline: 'gathered',
  gather: 'gathered',
  align: 'aligned',
  flalign: 'aligned',
  alignat: 'aligned',
  eqnarray: 'aligned',
}

const CODE = new Set(['verbatim', 'Verbatim', 'semiverbatim', 'lstlisting', 'minted'])
const LISTS = new Set(['itemize', 'enumerate', 'description'])
const TABLES = new Set(['tabular', 'tabularx', 'tabulary', 'longtable', 'array'])
/** Environments whose content is kept as it is, their arguments read and dropped. */
const CONTAINERS: Record<string, number> = {
  center: 0,
  flushleft: 0,
  flushright: 0,
  figure: 0,
  table: 0,
  minipage: 1,
  quote: 0,
  quotation: 0,
  verse: 0,
  abstract: 0,
  column: 1,
  onlyenv: 0,
  uncoverenv: 0,
  visibleenv: 0,
  overprint: 0,
  small: 0,
  footnotesize: 0,
  scriptsize: 0,
  large: 0,
}
const BLOCKS = new Set(['block', 'alertblock', 'exampleblock'])
const THEOREMS = new Set([
  'theorem',
  'definition',
  'lemma',
  'corollary',
  'proof',
  'example',
  'examples',
  'fact',
  'problem',
  'solution',
])
const DRAWINGS = new Set(['tikzpicture', 'pgfpicture', 'picture', 'thebibliography'])

/** Strips what display math in Koma cannot hold: labels and equation numbering marks. */
const mathBody = (tex: string) =>
  tex
    .replace(/\\(?:label|tag)\*?\{[^{}]*\}/g, '')
    .replace(/\\(?:nonumber|notag)\b/g, '')
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
    .join('\n')

/** The elements a frame's body, or any part of it, holds. */
export function frameElements(
  source: string,
  reading: TexReading,
  frame: FrameParts,
): ImportedElement[] {
  reading.depth.enter()
  const elements: ImportedElement[] = []
  let start = 0
  const flush = (until: number) => {
    const text = inlineText(source.slice(start, until), reading)
    if (hasText(text)) elements.push({ kind: 'paragraph', text })
  }
  let at = 0
  while (at < source.length) {
    const char = source[at]
    if (char === '\n' && /^\n[ \t]*\n/.test(source.slice(at, at + 80))) {
      flush(at)
      at = skipSpace(source, at)
      start = at
      continue
    }
    if (char === '{') {
      at = group(source, at)?.end ?? at + 1
      continue
    }
    const display = source.startsWith('$$', at) || source.startsWith('\\[', at)
    const math = display ? mathAt(source, at) : char === '$' ? mathAt(source, at) : undefined
    if (math && display) {
      flush(at)
      if (math.tex) elements.push({ kind: 'math', tex: mathBody(math.tex) })
      at = start = math.end
      continue
    }
    if (math) {
      at = math.end
      continue
    }
    if (char !== '\\') {
      at++
      continue
    }
    const { name, end } = command(source, at)
    const block = blockCommand(source, name, end, reading, frame)
    if (block === undefined) {
      at = name === 'verb' ? source.indexOf(source[end] ?? '', end + 1) + 1 || end : end
      continue
    }
    flush(at)
    elements.push(...block.elements)
    at = start = block.end
  }
  flush(source.length)
  reading.depth.leave()
  return elements
}

/** A command that stands as a block, with what it makes; undefined for one inside text. */
function blockCommand(
  source: string,
  name: string,
  end: number,
  reading: TexReading,
  frame: FrameParts,
): { elements: ImportedElement[]; end: number } | undefined {
  const { warner } = reading
  const take = (count: number) => argumentsAt(source, end, count)
  switch (name) {
    case 'begin': {
      const named = group(source, skipSpace(source, end))
      if (!named) return undefined
      return environmentElements(source, named.body.trim(), named.end, reading, frame)
    }
    case 'frametitle':
    case 'framesubtitle': {
      const args = take(1)
      const text = inlineText(args.groups[0] ?? '', reading)
      if (name === 'frametitle') frame.title = text
      else frame.subtitle = text
      return { elements: [], end: args.end }
    }
    case 'note': {
      const args = take(1)
      const text = notesText(frameElements(args.groups[0] ?? '', reading, { notes: [] }))
      if (text) frame.notes.push(text)
      return { elements: [], end: args.end }
    }
    case 'titlepage':
    case 'maketitle':
      frame.cover = true
      return { elements: [], end }
    case 'includegraphics': {
      const args = take(1)
      return { elements: picture(args.groups[0] ?? '', reading), end: args.end }
    }
    case 'caption': {
      const args = take(1)
      const text = inlineText(args.groups[0] ?? '', reading)
      return { elements: hasText(text) ? [{ kind: 'paragraph', text }] : [], end: args.end }
    }
    case 'tableofcontents':
    case 'section':
    case 'subsection':
    case 'subsubsection':
    case 'bibliography': {
      warner.add('tex-not-carried', { command: name })
      return { elements: [], end: take(1).end }
    }
    default:
      if (!PROGRAM.has(name)) return undefined
      warner.add('tex-not-run', { command: name })
      return { elements: [], end: skipProgram(source, name, end) }
  }
}

/** A picture kept as a link when its path stays in the document's folder (IO-017, IO-020). */
function picture(path: string, reading: TexReading): ImportedElement[] {
  const safe = safePicturePath(path)
  if (!safe) {
    reading.warner.add('picture-outside', { path: quote(path) })
    return []
  }
  reading.warner.add('picture-linked', { path: quote(path) })
  return [{ kind: 'koma', source: linkedPicture(safe, '') }]
}

function environmentElements(
  source: string,
  name: string,
  after: number,
  reading: TexReading,
  frame: FrameParts,
): { elements: ImportedElement[]; end: number } {
  const { warner } = reading
  const base = name.replace(/\*$/, '')
  const verbatim = CODE.has(base)
  const args = argumentsAt(source, after, base === 'minted' || BLOCKS.has(base) ? 1 : 0)
  const env = environment(source, args.end, name, verbatim)
  const result = (elements: ImportedElement[]) => ({ elements, end: env.end })
  if (base in MATH) {
    const tex = mathBody(env.body)
    const wrap = MATH[base]
    return result(
      tex ? [{ kind: 'math', tex: wrap ? `\\begin{${wrap}}\n${tex}\n\\end{${wrap}}` : tex }] : [],
    )
  }
  if (verbatim) {
    const language =
      base === 'minted'
        ? args.groups[0]?.trim()
        : /(?:^|,)\s*language\s*=\s*\{?([\w+#-]+)/i.exec(args.options.join(','))?.[1]
    const code = env.body.replace(/^[ \t]*\n/, '').replace(/\n[ \t]*$/, '')
    return result([
      { kind: 'code', code, ...(language ? { language: language.toLowerCase() } : {}) },
    ])
  }
  if (LISTS.has(base)) return result([list(env.body, base, reading)])
  if (base === 'columns') return result([columns(env.body, reading)])
  if (TABLES.has(base)) return result(table(env.body, base, reading))
  if (DRAWINGS.has(base)) {
    warner.add('tex-environment', { name: quote(base) })
    return result([])
  }
  if (BLOCKS.has(base) || THEOREMS.has(base)) {
    const titleSource = BLOCKS.has(base) ? (args.groups[0] ?? '') : (args.options[0] ?? '')
    const label = THEOREMS.has(base) ? `${base[0]?.toUpperCase()}${base.slice(1)}` : ''
    const title = inlineText(titleSource, reading)
    const heading: ImportedText = label
      ? [
          { text: hasText(title) ? `${label} (` : label },
          ...(hasText(title) ? [...title, { text: ')' }] : []),
        ]
      : title
    warner.add('tex-block-box', { name: quote(base) })
    const body = frameElements(env.body, reading, frame)
    return result(hasText(heading) ? [{ kind: 'heading', level: 3, text: heading }, ...body] : body)
  }
  if (!(base in CONTAINERS)) warner.add('tex-environment-content', { name: quote(base) })
  const inner = base in CONTAINERS ? argumentsAt(env.body, 0, CONTAINERS[base] ?? 0).end : 0
  return result(frameElements(env.body.slice(inner), reading, frame))
}

/** Itemize, enumerate or description, nested lists as children (IO-017). */
function list(body: string, base: string, reading: TexReading): ImportedList {
  const { parts } = splitAt(body, 'item')
  const items = parts.map((part): ImportedListItem => {
    const args = argumentsAt(part, 0, 0)
    if (args.overlays.length) reading.warner.add('beamer-overlays')
    const term = base === 'description' ? inlineText(args.options[0] ?? '', reading) : []
    const elements = frameElements(part.slice(args.end), reading, { notes: [] })
    const text: ImportedText[] = hasText(term) ? [term.map((run) => ({ ...run, bold: true }))] : []
    let children: ImportedList | undefined
    for (const element of elements) {
      if (element.kind === 'paragraph') text.push(element.text)
      else if (element.kind === 'math') text.push([{ text: element.tex, math: true }])
      else if (element.kind === 'list')
        children = children
          ? { ...children, items: [...children.items, ...element.items] }
          : element
      else
        reading.warner.add('tex-list-item-content', {
          element: element.kind === 'koma' ? 'picture' : element.kind,
        })
    }
    const joined = text.flatMap((runs, index) =>
      index ? [{ text: index === 1 && hasText(term) ? ' ' : '\n' }, ...runs] : runs,
    )
    return children ? { text: joined, children } : { text: joined }
  })
  return { kind: 'list', ordered: base === 'enumerate', items }
}

/** A column's width as its share: `0.4\textwidth` is 40; a length in other units, none. */
function weightOf(width: string): number | undefined {
  const match = /^\s*(\d*\.?\d+)\s*\\(?:textwidth|linewidth|columnwidth|paperwidth|hsize)\s*$/.exec(
    width,
  )
  const share = match ? Number(match[1]) : Number.NaN
  return share > 0 && share <= 1 ? Math.round(share * 100) : undefined
}

/** Beamer's columns, each `\begin{column}{w}` or `\column{w}`, as one run of columns. */
function columns(body: string, reading: TexReading): ImportedElement {
  const found: ImportedColumn[] = []
  const add = (width: string, content: string) => {
    const weight = weightOf(width)
    if (weight === undefined && width.trim())
      reading.warner.add('tex-column-width', { width: quote(width) })
    found.push({
      ...(weight === undefined ? {} : { weight }),
      elements: frameElements(content, reading, { notes: [] }),
    })
  }
  const begun = [...body.matchAll(/\\begin\s*\{column\}/g)]
  if (begun.length)
    for (const match of begun) {
      const args = argumentsAt(body, (match.index ?? 0) + match[0].length, 1)
      add(args.groups[0] ?? '', environment(body, args.end, 'column').body)
    }
  else
    for (const part of splitAt(body, 'column').parts) {
      const args = argumentsAt(part, 0, 1)
      add(args.groups[0] ?? '', part.slice(args.end))
    }
  return { kind: 'columns', columns: found }
}

const RULES =
  /\\(?:hline|toprule|midrule|bottomrule|endhead|endfirsthead)\b|\\c(?:line|midrule)(?:\([^)]*\))?\{[^}]*\}/g

/** Splits at a top-level `separator` (`\\` or `&`), outside brace groups. */
function splitTop(source: string, separator: string): string[] {
  const parts: string[] = []
  let start = 0
  for (let at = 0; at < source.length; at++) {
    if (source[at] === '{') at = (group(source, at)?.end ?? at + 1) - 1
    else if (source.startsWith(separator, at) && (separator !== '&' || source[at - 1] !== '\\')) {
      parts.push(source.slice(start, at))
      at += separator.length - 1
      start = at + 1
    } else if (source[at] === '\\') at++
  }
  parts.push(source.slice(start))
  return parts
}

/** A tabular as a table, its first row the header (IO-017). */
function table(body: string, base: string, reading: TexReading): ImportedElement[] {
  const spec = argumentsAt(
    body,
    0,
    base === 'tabular' || base === 'array' || base === 'longtable' ? 1 : 2,
  )
  const rows = splitTop(body.slice(spec.end).replace(RULES, ''), '\\\\')
    .map((row) => row.replace(/^\s*\[[^\]]*\]/, ''))
    .filter((row) => row.trim())
    .map((row) => splitTop(row, '&').map((cell) => inlineText(cell, reading)))
  const [header, ...rest] = rows
  return header ? [{ kind: 'table', header, rows: rest }] : []
}
