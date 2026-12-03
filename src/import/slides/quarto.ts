/**
 * Quarto's Reveal.js slides (IO-016): a title page from the document's title, subtitle, author
 * and date; a page at each `##` heading (the slide level) or `---` line, a section opener at each
 * `#`; Pandoc divs, of which `.notes` are presenter notes and `.columns` Koma columns.
 */
import type { ImportedMetadata } from '../ir'
import {
  fencedLines,
  prepareBody,
  splitAtHeadings,
  splitAtRules,
  takeComments,
  takeTitle,
} from './body'
import { emptyDraft, type PageDraft, type PagePart, type Reading } from './reading'
import { type Settings, settingText, unread } from './settings'

const READ = new Set(['title', 'subtitle', 'author', 'date', 'format', 'lang'])
const FORMAT_READ = new Set(['slide-level', 'width', 'height'])

interface Div {
  readonly classes: readonly string[]
  readonly attrs: string
  readonly children: Node[]
}
type Node = string | Div

/** A page's lines as Pandoc divs (`::: {.notes}` … `:::`), outside code. */
function divs(text: string): Node[] {
  const lines = text.split('\n')
  const fenced = fencedLines(lines)
  const root: Node[] = []
  const open: Div[] = []
  for (const [at, line] of lines.entries()) {
    const into = open.at(-1)?.children ?? root
    const fence = fenced[at] ? undefined : /^:{3,}[ \t]*(\{[^}]*\}|[\w-]+)?[ \t]*$/.exec(line)
    if (!fence?.[1]) {
      if (fence && open.length) open.pop()
      else into.push(line)
      continue
    }
    const attrs = fence[1].startsWith('{') ? fence[1].slice(1, -1) : `.${fence[1]}`
    const div: Div = {
      classes: [...attrs.matchAll(/(?:^|\s)\.([\w-]+)/g)].map((match) => match[1] ?? ''),
      attrs: attrs.replace(/(?:^|\s)\.[\w-]+/g, '').trim(),
      children: [],
    }
    into.push(div)
    open.push(div)
  }
  return root
}

/** The Markdown inside divs that Koma has no block for; each such div is said once. */
function inline(nodes: readonly Node[], draft: PageDraft, reading: Reading): string[] {
  return nodes.flatMap((node) => {
    if (typeof node === 'string') return [node]
    if (node.classes.includes('notes')) {
      draft.notes.push(inline(node.children, draft, reading).join('\n'))
      return []
    }
    const [name = node.attrs || 'div'] = node.classes
    if (name === 'incremental' || name === 'fragment' || name === 'nonincremental')
      reading.warn('quarto-steps')
    else reading.warn('quarto-block', { name })
    return ['', ...inline(node.children, draft, reading), '']
  })
}

/** The page's parts: Markdown, with each `.columns` div a run of Koma columns. */
function parts(nodes: readonly Node[], draft: PageDraft, reading: Reading): PagePart[] {
  const out: PagePart[] = []
  let markdown: Node[] = []
  const flush = () => {
    const text = prepareBody(inline(markdown, draft, reading).join('\n'), reading)
    if (text.trim()) out.push({ kind: 'markdown', text })
    markdown = []
  }
  for (const node of nodes) {
    if (typeof node === 'string' || !node.classes.includes('columns')) {
      markdown.push(node)
      continue
    }
    flush()
    const columns = node.children.filter(
      (child): child is Div => typeof child !== 'string' && child.classes.includes('column'),
    )
    out.push({
      kind: 'columns',
      columns: columns.map((column) => {
        const width = /\bwidth="?(\d+(?:\.\d+)?)%"?/.exec(column.attrs)?.[1]
        const text = prepareBody(inline(column.children, draft, reading).join('\n'), reading)
        return { ...(width ? { weight: Number(width) } : {}), text }
      }),
    })
    if (
      node.children.some((child) =>
        typeof child === 'string' ? child.trim() : !columns.includes(child),
      )
    )
      reading.warn('quarto-between-columns')
  }
  flush()
  return out
}

/** A title heading's text without Pandoc attributes; any but an id is said. */
function plainTitle(title: string, reading: Reading): string {
  const attrs = /\s*\{([^}]*)\}\s*$/.exec(title)
  if (!attrs) return title
  if (attrs[1]?.replace(/#[\w-]+/g, '').trim())
    reading.warn('heading-attributes', { attributes: `{${attrs[1]}}` })
  return title.slice(0, attrs.index)
}

/** Authors as one line: names from strings or `name` fields. */
function authors(value: unknown): string | undefined {
  const list = Array.isArray(value) ? value : [value]
  const names = list
    .map((author) =>
      author && typeof author === 'object'
        ? settingText((author as { name?: unknown }).name)
        : settingText(author),
    )
    .filter((name): name is string => !!name)
  return names.length ? names.join(', ') : undefined
}

/** The title page Quarto makes from the document's settings. */
function coverOf(title: string, settings: Settings, author: string | undefined): PageDraft {
  const cover = emptyDraft()
  cover.layout = 'cover'
  cover.title = title
  const frames = {
    subtitle: settingText(settings.subtitle),
    authors: author,
    date: settingText(settings.date),
  }
  for (const [name, text] of Object.entries(frames)) if (text) cover.frames.push({ name, text })
  return cover
}

export function readQuarto(
  body: string,
  settings: Settings,
  reading: Reading,
): { metadata: ImportedMetadata; drafts: PageDraft[] } {
  const format = settings.format
  const revealjs =
    format && typeof format === 'object' ? (format as Record<string, unknown>).revealjs : undefined
  const options = revealjs && typeof revealjs === 'object' ? (revealjs as Settings) : {}
  unread(
    [
      ...Object.keys(settings).filter((key) => !READ.has(key)),
      ...Object.keys(options).filter((key) => !FORMAT_READ.has(key)),
    ],
    'Quarto',
    reading,
  )
  const level = Number(options['slide-level'] ?? 2) || 2
  const width = Number(options.width)
  const height = Number(options.height)
  const title = settingText(settings.title)
  const author = authors(settings.author)
  const drafts: PageDraft[] = []
  if (title) drafts.push(coverOf(title, settings, author))
  const pages = splitAtRules(body)
    .flatMap((page) => splitAtHeadings(page.text, level))
    .filter((page) => page.trim())
  for (const page of pages) {
    reading.page = drafts.length + 1
    const draft = emptyDraft()
    const { text } = takeComments(page)
    const taken = takeTitle(text, level)
    if (taken.title !== undefined) {
      draft.title = plainTitle(taken.title, reading)
      if (/^\s*#[^#]/.test(text.trimStart()) && level > 1) draft.layout = 'section'
    }
    draft.parts = parts(divs(taken.rest), draft, reading)
    drafts.push(draft)
  }
  reading.page = undefined
  return {
    metadata: {
      ...(title ? { title } : {}),
      ...(width > 0 && height > 0 ? { aspectRatio: { width, height } } : {}),
    },
    drafts,
  }
}
