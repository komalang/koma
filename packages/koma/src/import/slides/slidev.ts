/**
 * Slidev (IO-016): pages between `---` lines, each with its own settings block, the deck's
 * settings in the frontmatter (which are the first page's as well), the comments closing a page
 * as its presenter notes, and `two-cols` pages split at `::right::` into two Koma columns.
 */
import type { ImportedMetadata } from '../ir'
import { fencedLines, prepareBody, splitAtRules, takeComments, takeTitle } from './body'
import { emptyDraft, liftSubtitle, type PageDraft, type PagePart, type Reading } from './reading'
import { ratioOf, readSettings, type Settings, settingText, unread } from './settings'

/** The deck's own settings, read or with no effect on what a page shows. */
const DECK = new Set([
  'title',
  'author',
  'info',
  'aspectRatio',
  'canvasWidth',
  'theme',
  'highlighter',
  'lineNumbers',
  'colorSchema',
  'drawings',
  'download',
  'exportFilename',
  'fonts',
  'mdc',
  'routerMode',
  'selectable',
  'record',
  'monaco',
  'favicon',
  'titleTemplate',
  'addons',
  'defaults',
  'themeConfig',
  'presenter',
  'browserExporter',
  'transition',
  'seoMeta',
  'hideInToc',
])
/** Deck settings that change how pages look, which Koma's theme decides instead. */
const LOOK = ['theme', 'themeConfig', 'fonts', 'colorSchema', 'transition', 'defaults']

const LAYOUTS: Record<string, string | undefined> = {
  cover: 'cover',
  intro: 'cover',
  section: 'section',
  default: undefined,
  center: undefined,
  none: undefined,
  end: undefined,
  'two-cols': undefined,
  'two-cols-header': undefined,
}

const KEY_LINE = /^[A-Za-z][\w-]*[ \t]*:/

/** Whether a piece between `---` lines is a page's settings block rather than a page. */
const isSettings = (text: string) => {
  const lines = text.split('\n').filter((line) => line.trim())
  return (
    lines.length > 0 &&
    KEY_LINE.test(lines[0] ?? '') &&
    lines.every((line) => KEY_LINE.test(line) || /^\s/.test(line) || /^\s*#/.test(line))
  )
}

/** The text of a page by its slot marks (`::right::`), the part before any mark as `default`. */
function bySlot(text: string): Map<string, string> {
  const lines = text.split('\n')
  const fenced = fencedLines(lines)
  const slots = new Map<string, string[]>([['default', []]])
  let current = slots.get('default') ?? []
  for (const [at, line] of lines.entries()) {
    const mark = fenced[at] ? undefined : /^::([A-Za-z][\w-]*)::[ \t]*$/.exec(line)?.[1]
    if (mark === undefined) current.push(line)
    else {
      current = slots.get(mark) ?? []
      slots.set(mark, current)
    }
  }
  return new Map([...slots].map(([name, kept]) => [name, kept.join('\n')]))
}

function pageParts(text: string, layout: string, reading: Reading): PagePart[] {
  const slots = bySlot(text)
  const ready = (name: string) => prepareBody(slots.get(name) ?? '', reading)
  const parts: PagePart[] = []
  const add = (markdown: string) => {
    if (markdown.trim()) parts.push({ kind: 'markdown', text: markdown })
  }
  if (layout === 'two-cols' || layout === 'two-cols-header') {
    const header = layout === 'two-cols-header'
    if (header) add(ready('default'))
    parts.push({
      kind: 'columns',
      columns: [{ text: ready(header ? 'left' : 'default') }, { text: ready('right') }],
    })
  } else add(ready('default'))
  const taken = layout === 'two-cols-header' ? ['default', 'left', 'right'] : ['default', 'right']
  for (const name of slots.keys())
    if (!(layout.startsWith('two-cols') ? taken : ['default']).includes(name)) {
      reading.warn('slidev-slot', { name })
      add(ready(name))
    }
  return parts
}

export function readSlidev(
  body: string,
  settings: Settings,
  reading: Reading,
): { metadata: ImportedMetadata; drafts: PageDraft[] } {
  const looks = LOOK.filter((key) => key in settings)
  if (looks.length)
    reading.warn(looks.length > 1 ? 'slidev-looks' : 'slidev-look', { looks: looks.join(', ') })
  const pieces = splitAtRules(body).map((piece) => piece.text)
  const pages: { text: string; settings: Settings }[] = []
  // The deck's settings are the first page's too.
  let next: Settings = Object.fromEntries(
    Object.entries(settings).filter(([key]) => !DECK.has(key)),
  )
  pieces.forEach((piece, index) => {
    if (index > 0 && index + 1 < pieces.length && isSettings(piece)) {
      reading.page = pages.length + 1
      next = readSettings(piece, reading)
      return
    }
    if (index === 0 && !piece.trim() && pieces.length > 1) return
    pages.push({ text: piece, settings: next })
    next = {}
  })
  const drafts = pages.map((page, index) => {
    reading.page = index + 1
    const { layout: named, ...rest } = page.settings
    const layout = settingText(named) ?? (index === 0 ? 'cover' : 'default')
    const draft = emptyDraft()
    const known = Object.hasOwn(LAYOUTS, layout)
    if (!known) reading.warn('slidev-layout', { layout })
    const koma = known ? LAYOUTS[layout] : undefined
    if (koma) draft.layout = koma
    unread(Object.keys(rest), 'Slidev', reading, true)
    const { text, comments } = takeComments(page.text)
    for (const comment of comments)
      if (comment.trailing && comment.body) draft.notes.push(comment.body)
    const { title, rest: after } = takeTitle(text, 2)
    if (title !== undefined) draft.title = title
    draft.parts = pageParts(after, layout, reading)
    liftSubtitle(draft)
    return draft
  })
  reading.page = undefined
  const title = settingText(settings.title)
  const author = settingText(settings.author)
  const ratio = ratioOf(settings.aspectRatio)
  return {
    metadata: {
      ...(title ? { title } : {}),
      ...(author ? { author } : {}),
      ...(ratio ? { aspectRatio: ratio } : {}),
    },
    drafts,
  }
}
