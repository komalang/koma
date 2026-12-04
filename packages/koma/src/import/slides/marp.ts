/**
 * Marp (IO-016): pages between `---` lines (and before headings, with `headingDivider`),
 * directives in the frontmatter and in HTML comments, and every other comment a presenter note.
 * A `lead` page is a cover on the first page and a section opener after it.
 */
import type { ImportedMetadata } from '../ir'
import { prepareBody, splitAtHeadings, splitAtRules, takeComments, takeTitle } from './body'
import { emptyDraft, liftSubtitle, type PageDraft, type Reading } from './reading'
import { ratioOf, type Settings, settingText, unread } from './settings'

/** Directives a comment may hold, page by page or for the whole document. */
const DIRECTIVES = new Set([
  'paginate',
  'header',
  'footer',
  'class',
  'backgroundColor',
  'backgroundImage',
  'backgroundPosition',
  'backgroundRepeat',
  'backgroundSize',
  'color',
  'theme',
  'style',
  'headingDivider',
  'lang',
  'math',
  'transition',
])

/** Frontmatter keys read here or with no effect on what a page shows. */
const READ = new Set(['marp', 'title', 'author', 'size', 'headingDivider', 'class', 'math', 'lang'])
const PAGE_ONLY = new Set(['description', 'keywords', 'url', 'image'])

/** A comment of directives only (`_class: lead`), read as YAML lines; undefined for a note. */
function directives(body: string): [string, string][] | undefined {
  const lines = body.split('\n').filter((line) => line.trim())
  const pairs = lines.map((line) => /^\s*(_?)([A-Za-z]+)\s*:\s*(.*?)\s*$/.exec(line))
  if (!lines.length || pairs.some((pair) => !pair || !DIRECTIVES.has(pair[2] ?? ''))) return
  return pairs.map((pair) => [
    `${pair?.[1]}${pair?.[2]}`,
    pair?.[3]?.replace(/^["']|["']$/g, '') ?? '',
  ])
}

function notCarried(key: string, reading: Reading): void {
  const name = key.replace(/^_/, '')
  if (name === 'paginate') reading.warn('marp-paginate')
  else if (name === 'theme') reading.warn('marp-theme')
  else if (name === 'style') reading.warn('custom-css')
  else if (name !== 'lang' && name !== 'math') reading.warn('marp-directive', { name })
}

/** A page's classes: `class` holds for the pages after it, `_class` for its own page only. */
interface Classes {
  kept?: string | undefined
  spot?: string
}

/** A comment as directives, a fitted heading's mark, or a presenter note. */
function readComment(body: string, classes: Classes, draft: PageDraft, reading: Reading): void {
  const read = directives(body)
  if (!read) {
    if (body === 'fit') reading.warn('marp-fitted-heading')
    else if (body) draft.notes.push(body)
    return
  }
  for (const [key, value] of read) {
    if (key === '_class') classes.spot = value
    else if (key === 'class') classes.kept = value
    else notCarried(key, reading)
  }
}

export function readMarp(
  body: string,
  settings: Settings,
  reading: Reading,
): { metadata: ImportedMetadata; drafts: PageDraft[] } {
  const size = settingText(settings.size)
  const ratio = ratioOf(size)
  if (size && !ratio) reading.warn('marp-size', { size })
  for (const key of Object.keys(settings))
    if (!READ.has(key) && !PAGE_ONLY.has(key)) notCarried(key, reading)
  const unknown = Object.keys(settings).filter((key) => PAGE_ONLY.has(key))
  if (unknown.length) unread(unknown, 'Marp', reading)
  const divider = Number(settings.headingDivider)
  let kept = settingText(settings.class)
  const pages = splitAtRules(body)
    .flatMap((page) => (divider >= 1 ? splitAtHeadings(page.text, divider) : [page.text]))
    .filter((page, index) => index > 0 || page.trim())
  const drafts = pages.map((page, index) => {
    reading.page = index + 1
    const { text, comments } = takeComments(page)
    const draft = emptyDraft()
    const classes: Classes = { kept }
    for (const comment of comments) readComment(comment.body, classes, draft, reading)
    kept = classes.kept
    const named = (classes.spot ?? kept ?? '').split(/\s+/).filter(Boolean)
    for (const name of named) if (name !== 'lead') reading.warn('marp-class', { name })
    if (named.includes('lead')) draft.layout = index === 0 ? 'cover' : 'section'
    const { title, rest } = takeTitle(text, 2)
    if (title !== undefined) draft.title = title
    const prepared = prepareBody(rest, reading)
    if (prepared.trim()) draft.parts.push({ kind: 'markdown', text: prepared })
    liftSubtitle(draft)
    return draft
  })
  reading.page = undefined
  const title = settingText(settings.title)
  const author = settingText(settings.author)
  return {
    metadata: {
      ...(title ? { title } : {}),
      ...(author ? { author } : {}),
      ...(ratio ? { aspectRatio: ratio } : {}),
    },
    drafts,
  }
}
