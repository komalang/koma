/**
 * LaTeX Beamer slides (`.tex`) read into the imported form (IO-017), statically and on a best
 * effort: each frame a page, its `\frametitle` the page's title and the rest its body, the title
 * page a cover, `\note` the presenter notes. The file is read as text, never run: no macro is
 * defined or expanded, `\input` and `\include` are never followed, and a picture is only ever
 * linked by a path inside the document's folder (IO-020). LaTeX papers are another effort.
 */
import type { ImportInput } from '../importer'
import {
  ImportError,
  type ImportedDeck,
  type ImportedElement,
  type ImportedSlide,
  type ImportedSlot,
  type ImportedText,
} from '../ir'
import { type FrameParts, frameElements } from './beamer-blocks'
import { hasText, PAGE_LIMIT, untrustedText, Warnings } from './common'
import { PROGRAM, skipProgram } from './tex-commands'
import { inlineText, plainText, type TexReading } from './tex-inline'
import {
  argumentsAt,
  command,
  Depth,
  environment,
  group,
  skipSpace,
  stripComments,
} from './tex-scan'

/** The page proportions Beamer's `aspectratio` option names; Beamer's own default is 4:3. */
const ASPECT: Record<string, { width: number; height: number }> = {
  '169': { width: 16, height: 9 },
  '1610': { width: 16, height: 10 },
  '149': { width: 14, height: 9 },
  '54': { width: 5, height: 4 },
  '43': { width: 4, height: 3 },
  '32': { width: 3, height: 2 },
}

interface Settings {
  title?: string
  subtitle?: string
  author?: string
  date?: string
}

const paragraph = (text: ImportedText): ImportedElement => ({ kind: 'paragraph', text })
const oneLine = (text: ImportedText): ImportedText =>
  text.map((run) => (run.math || run.code ? run : { ...run, text: run.text.replaceAll('\n', ' ') }))

/** A frame as a page: its title and subtitle in their frames, the body in `[main:]` when titled. */
function pageOf(
  frame: FrameParts,
  body: ImportedElement[],
  settings: Settings,
  reading: TexReading,
): ImportedSlide {
  const slots: ImportedSlot[] = []
  const slot = (name: string, text: ImportedText | string | undefined) => {
    const runs = typeof text === 'string' ? inlineText(text, reading) : text
    if (runs && hasText(runs)) slots.push({ name, elements: [paragraph(oneLine(runs))] })
  }
  if (frame.cover) {
    slot('title', frame.title ?? settings.title)
    slot('subtitle', frame.subtitle ?? settings.subtitle)
    slot('authors', settings.author)
    slot('date', settings.date)
  } else {
    slot('title', frame.title)
    slot('subtitle', frame.subtitle)
  }
  const framed = slots.length > 0 && !frame.cover
  if (framed && body.length) slots.push({ name: 'main', elements: body })
  const notes = frame.notes.join('\n\n').trim()
  return {
    ...(frame.cover ? { layout: 'cover' } : {}),
    ...(slots.length ? { slots } : {}),
    elements: framed ? [] : body,
    ...(notes ? { notes } : {}),
  }
}

/** A frame opened by `\begin{frame}` or `\frame` at `end`: its page and where it ends. */
function readFrame(
  source: string,
  end: number,
  wrapped: boolean,
  settings: Settings,
  reading: TexReading,
) {
  const head = argumentsAt(source, end, wrapped ? 0 : 2)
  if (head.options.some((option) => /\ballowframebreaks\b/.test(option)))
    reading.warner.add('beamer-frame-breaks')
  let body: string
  let close: number
  if (wrapped) {
    const inner = group(source, skipSpace(source, head.end))
    body = inner?.body ?? ''
    close = inner?.end ?? head.end
  } else {
    const env = environment(source, head.end, 'frame')
    body = env.body
    close = env.end
  }
  const frame: FrameParts = { notes: [] }
  if (head.groups[0] !== undefined) frame.title = inlineText(head.groups[0], reading)
  if (head.groups[1] !== undefined) frame.subtitle = inlineText(head.groups[1], reading)
  const elements = frameElements(body, reading, frame)
  return { slide: pageOf(frame, elements, settings, reading), end: close }
}

const SETTINGS = new Set(['title', 'subtitle', 'author', 'date'])

/** Reads a Beamer file (IO-017). */
export function readBeamer(input: ImportInput): ImportedDeck {
  const source = stripComments(untrustedText(input, 'LaTeX Beamer'))
  const warner = new Warnings()
  const reading: TexReading = { warner, depth: new Depth() }
  const settings: Settings = {}
  const slides: ImportedSlide[] = []
  let aspectRatio = ASPECT['43']
  const addPage = (slide: ImportedSlide) => {
    if (slides.length >= PAGE_LIMIT)
      throw new ImportError('unreadable', `${input.name} has more than ${PAGE_LIMIT} frames`)
    slides.push(slide)
  }
  let at = 0
  while (at < source.length) {
    at = source.indexOf('\\', at)
    if (at < 0) break
    const { name, end } = command(source, at)
    at = end
    if (name === 'begin' || name === 'frame') {
      const env = name === 'begin' ? group(source, skipSpace(source, end)) : undefined
      if (name === 'begin' && env?.body.trim() !== 'frame') continue
      warner.page = slides.length + 1
      const read = readFrame(source, env?.end ?? end, name === 'frame', settings, reading)
      addPage(read.slide)
      warner.page = undefined
      at = read.end
    } else if (name === 'documentclass') {
      const args = argumentsAt(source, end, 1)
      const ratio = /\baspectratio\s*=\s*(\d+)/.exec(args.options.join(','))?.[1]
      if (ratio && ASPECT[ratio]) aspectRatio = ASPECT[ratio]
      at = args.end
    } else if (SETTINGS.has(name)) {
      const args = argumentsAt(source, end, 1)
      const value = plainText(args.groups[0] ?? '', reading)
        .replace(/\s+/g, ' ')
        .replace(/ ,/g, ',')
        .trim()
      if (value) settings[name as keyof Settings] = value
      at = args.end
    } else if (name === 'note' && slides.length) {
      // A note after a frame belongs to that frame.
      const args = argumentsAt(source, end, 1)
      const frame: FrameParts = { notes: [] }
      frameElements(`\\note{${args.groups[0] ?? ''}}`, reading, frame)
      const last = slides.at(-1)
      if (last && frame.notes.length)
        slides[slides.length - 1] = {
          ...last,
          notes: [last.notes, ...frame.notes].filter(Boolean).join('\n\n'),
        }
      at = args.end
    } else if (name === 'maketitle' || name === 'titlepage') {
      addPage(pageOf({ cover: true, notes: [] }, [], settings, reading))
    } else if (/^use(?:color|font|inner|outer)?theme$/.test(name)) {
      warner.add('beamer-theme')
      at = argumentsAt(source, end, 1).end
    } else if (name === 'institute') {
      warner.add('beamer-institute')
      at = argumentsAt(source, end, 1).end
    } else if (name === 'AtBeginSection' || name === 'AtBeginSubsection' || name === 'againframe') {
      warner.add('tex-not-carried', { command: name })
      at = argumentsAt(source, end, 1).end
    } else if (PROGRAM.has(name)) {
      if (name !== 'usepackage' && name !== 'RequirePackage')
        warner.add('tex-not-run', { command: name })
      at = skipProgram(source, name, end)
    }
  }
  warner.page = undefined
  if (slides.length === 0) throw new ImportError('unreadable', `${input.name} has no frames`)
  const { title, author } = settings
  return {
    format: { id: 'beamer' },
    metadata: {
      ...(title ? { title } : {}),
      ...(author ? { author } : {}),
      ...(aspectRatio ? { aspectRatio } : {}),
    },
    slides,
    assets: [],
    warnings: warner.list,
  }
}
