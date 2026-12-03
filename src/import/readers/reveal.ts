/**
 * Reveal.js slide shows (`.html`) read into the imported form (IO-018): each `<section>` under
 * `.slides` a page, a vertical stack's sections each a page in order, the heading opening a page
 * its title, `<aside class="notes">` its presenter notes. A `data-markdown` section goes through
 * the Markdown translation. The page is untrusted HTML read by the import layer's own parser:
 * nothing is run or fetched, and a Markdown file a section names is not followed.
 */
import type { ImportInput } from '../importer'
import {
  ImportError,
  type ImportedDeck,
  type ImportedElement,
  type ImportedSlide,
  type ImportedSlot,
} from '../ir'
import { Reading, slideOf } from '../slides/reading'
import { capped, PAGE_LIMIT, quote, untrustedText, Warnings } from './common'
import { htmlElements } from './html-blocks'
import { classes, find, type HtmlElement, parseHtml, textContent } from './html-tree'
import { cleanMarkdown, dedent, markdownDraft } from './markdown-pages'

/** The sections that are pages: a section holding sections is a stack of them. */
function pagesIn(from: HtmlElement, into: HtmlElement[]): HtmlElement[] {
  for (const child of from.children) {
    if (child.kind !== 'element') continue
    if (child.name !== 'section') pagesIn(child, into)
    else if (child.children.some((inner) => inner.kind === 'element' && inner.name === 'section'))
      pagesIn(child, into)
    else into.push(child)
  }
  return into
}

/** Reveal's per-page settings that Koma does not carry. */
function settings(section: HtmlElement, warner: Warnings): void {
  for (const key of section.attrs.keys()) {
    if (key.startsWith('data-background')) warner.add('reveal-background')
    else if (/^data-(?:transition|auto-animate)/.test(key)) warner.add('reveal-transitions')
  }
}

const isHeading = (element: ImportedElement | undefined) => element?.kind === 'heading'

/** A page of HTML: its opening heading the title, the rest in `[main:]`; the first `<h1>` a cover. */
function htmlSlide(section: HtmlElement, first: boolean, warner: Warnings): ImportedSlide {
  const notes: string[] = []
  const elements = htmlElements(section.children, { warner, notes })
  const extra = section.attrs.get('data-notes')
  if (extra?.trim()) notes.push(extra.trim())
  const [opening, ...rest] = elements
  const slots: ImportedSlot[] = []
  let body = elements
  let cover = false
  if (opening?.kind === 'heading') {
    slots.push({ name: 'title', elements: [{ kind: 'paragraph', text: opening.text }] })
    body = rest
    cover = first && opening.level === 1
    const [only] = rest
    if (cover && rest.length === 1 && (only?.kind === 'paragraph' || isHeading(only))) {
      const text = only.kind === 'paragraph' || only.kind === 'heading' ? only.text : []
      slots.push({ name: 'subtitle', elements: [{ kind: 'paragraph', text }] })
      body = []
    }
  }
  const framed = slots.length > 0 && !cover
  if (framed && body.length) slots.push({ name: 'main', elements: body })
  const text = notes.filter(Boolean).join('\n\n')
  return {
    ...(cover ? { layout: 'cover' } : {}),
    ...(slots.length ? { slots } : {}),
    elements: framed ? [] : body,
    ...(text ? { notes: text } : {}),
  }
}

/** A `data-markdown` section's pages, split where its separators are lines of dashes. */
function markdownSlides(section: HtmlElement, first: boolean, reading: Reading): ImportedSlide[] {
  const file = section.attrs.get('data-markdown')?.trim()
  if (file) {
    reading.warn('reveal-markdown-file', { file: quote(file) })
    return []
  }
  const area = find(section, (element) => element.name === 'textarea')
  const text = dedent(area ? textContent(area) : textContent(section))
  // The separators are regular expressions; only the usual dashed lines are read, never compiled.
  const across = section.attrs.get('data-separator')
  const down = section.attrs.get('data-separator-vertical')
  for (const given of [across, down])
    if (given && !/^\^?(?:\\r\?)?(?:\\n)?-{2,3}(?:\\r\?)?(?:\\n)?\$?$/.test(given))
      reading.warn('reveal-separator', { separator: quote(given) })
  const pattern = [
    across?.includes('---') && '---',
    down?.includes('--') && !down.includes('---') && '--',
  ]
    .filter(Boolean)
    .join('|')
  const pages = pattern ? text.split(new RegExp(`^(?:${pattern})[ \\t]*$`, 'm')) : [text]
  return pages.map((page, index) => {
    const [notesAt] = [...page.matchAll(/^[ \t]*notes?:/gim)]
    const content = notesAt ? page.slice(0, notesAt.index) : page
    const notes = notesAt ? page.slice((notesAt.index ?? 0) + notesAt[0].length) : ''
    const draft = markdownDraft(
      cleanMarkdown(content, reading),
      first && index === 0 && /^\s*# /.test(content),
    )
    if (notes.trim()) draft.notes.push(cleanMarkdown(notes.trim(), reading))
    return slideOf(draft, reading)
  })
}

/** Reads a Reveal.js page (IO-018). */
export function readReveal(input: ImportInput): ImportedDeck {
  const html = parseHtml(untrustedText(input, 'Reveal.js'))
  const container =
    find(html, (element) => classes(element).includes('slides')) ??
    find(html, (element) => classes(element).includes('reveal')) ??
    html
  const warner = new Warnings()
  const reading = new Reading('reveal')
  const slides: ImportedSlide[] = []
  for (const section of pagesIn(container, [])) {
    warner.page = reading.page = slides.length + 1
    settings(section, warner)
    const first = slides.length === 0
    const read = section.attrs.has('data-markdown')
      ? markdownSlides(section, first, reading)
      : [htmlSlide(section, first, warner)]
    if (slides.length + read.length > PAGE_LIMIT)
      throw new ImportError('unreadable', `${input.name} has more than ${PAGE_LIMIT} sections`)
    slides.push(...read)
  }
  if (slides.length === 0)
    throw new ImportError('unreadable', `${input.name} has no Reveal.js sections`)
  const title = find(html, (element) => element.name === 'title')
  const name = title && textContent(title).replace(/\s+/g, ' ').trim()
  const warnings = [...warner.list, ...reading.warnings].sort(
    (a, b) => (a.page ?? 0) - (b.page ?? 0),
  )
  return {
    format: { id: 'reveal' },
    metadata: name ? { title: name } : {},
    slides,
    assets: [],
    warnings: capped(warnings),
  }
}
