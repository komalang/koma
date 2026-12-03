/**
 * remark.js slide shows (`.html`) read into the imported form (IO-018). remark keeps its slides
 * as Markdown in a `<textarea id="source">`, so they go through the Markdown translation: pages
 * break at `---`, `--` steps are flattened onto one page, `???` starts the notes, and a first
 * page of class `center, middle` is the cover. Nothing in the page is run or fetched; slides a
 * page would load from another file (`sourceUrl`) are not followed.
 */
import type { ImportInput } from '../importer'
import { ImportError, type ImportedDeck } from '../ir'
import { fencedLines } from '../slides/body'
import { Reading, slideOf } from '../slides/reading'
import { capped, PAGE_LIMIT, quote, untrustedText } from './common'
import { find, parseHtml, textContent } from './html-tree'
import { cleanMarkdown, markdownDraft } from './markdown-pages'

const LIST_ITEM = /^\s*(?:[-*+]|\d+[.)])\s/

/**
 * Splits remark Markdown at its `---` lines outside code. A `--` step joins its page: a list
 * continued after it stays one list, other text follows after a blank line.
 */
function splitSlides(markdown: string): { text: string; stepped: boolean }[] {
  const lines = markdown.split('\n')
  const fenced = fencedLines(lines)
  const slides = [{ lines: [] as string[], stepped: false }]
  let step = false
  lines.forEach((line, at) => {
    const slide = slides[slides.length - 1]
    if (!slide) return
    if (!fenced[at] && /^---[ \t]*$/.test(line)) {
      slides.push({ lines: [], stepped: false })
      step = false
    } else if (!fenced[at] && /^--[ \t]*$/.test(line)) {
      slide.stepped = step = true
    } else if (step && !line.trim()) {
      // Blank lines after a step wait for what follows it.
    } else {
      if (step) {
        while (slide.lines.length && !slide.lines.at(-1)?.trim()) slide.lines.pop()
        const before = slide.lines.at(-1) ?? ''
        if (!(LIST_ITEM.test(before) && LIST_ITEM.test(line)) && slide.lines.length)
          slide.lines.push('')
        step = false
      }
      slide.lines.push(line)
    }
  })
  return slides.map((slide) => ({ text: slide.lines.join('\n'), stepped: slide.stepped }))
}

/** A slide's own settings (`class: center, middle`) at its top, and the text after them. */
function properties(slide: string): { props: Map<string, string>; body: string } {
  const props = new Map<string, string>()
  const lines = slide.replace(/^\n+/, '').split('\n')
  let at = 0
  for (; at < lines.length; at++) {
    const match = /^([a-z][\w-]*):[ \t]*(.*)$/.exec(lines[at] ?? '')
    if (!match) break
    props.set(match[1] ?? '', (match[2] ?? '').trim())
  }
  return { props, body: lines.slice(at).join('\n') }
}

/** Reads a remark.js page (IO-018). */
export function readRemark(input: ImportInput): ImportedDeck {
  const html = parseHtml(untrustedText(input, 'remark'))
  const source =
    find(html, (element) => element.name === 'textarea' && element.attrs.get('id') === 'source') ??
    find(html, (element) => element.name === 'textarea')
  if (!source)
    throw new ImportError(
      'unreadable',
      `${input.name} holds no remark slides in a <textarea id="source">; slides it loads from another file are not followed`,
    )
  const title = find(html, (element) => element.name === 'title')
  const reading = new Reading('remark')
  const slides = []
  for (const slide of splitSlides(textContent(source).replace(/\r\n?/g, '\n'))) {
    const { props, body } = properties(slide.text)
    reading.page = slides.length + 1
    if (props.get('layout') === 'true' || props.get('exclude') === 'true') {
      reading.warn('remark-left-out-slide')
      continue
    }
    const [notesAt] = [...body.matchAll(/^\?\?\?[ \t]*$/gm)]
    const content = notesAt ? body.slice(0, notesAt.index) : body
    const notes = notesAt ? body.slice((notesAt.index ?? 0) + notesAt[0].length) : ''
    if (!content.trim() && !notes.trim() && props.size === 0) continue
    const names = (props.get('class') ?? '').split(/[\s,]+/).filter(Boolean)
    const cover = slides.length === 0 && names.includes('center') && names.includes('middle')
    for (const name of names)
      if (!cover || (name !== 'center' && name !== 'middle'))
        reading.warn('remark-class', { name: quote(name) })
    for (const key of props.keys())
      if (key !== 'class' && key !== 'name') reading.warn('remark-setting', { name: quote(key) })
    if (slide.stepped) reading.warn('remark-steps')
    const draft = markdownDraft(cleanMarkdown(content, reading, true), cover)
    if (notes.trim()) draft.notes.push(cleanMarkdown(notes.trim(), reading, true))
    if (slides.length >= PAGE_LIMIT)
      throw new ImportError('unreadable', `${input.name} has more than ${PAGE_LIMIT} slides`)
    slides.push(slideOf(draft, reading))
  }
  reading.page = undefined
  if (slides.length === 0) throw new ImportError('unreadable', `${input.name} has no remark slides`)
  const name = title && textContent(title).replace(/\s+/g, ' ').trim()
  return {
    format: { id: 'remark' },
    metadata: name ? { title: name } : {},
    slides,
    assets: [],
    warnings: capped(reading.warnings),
  }
}
