/**
 * What every slide-tool reader shares (IO-016): the page it is on, the warnings it gives, the
 * Koma it writes itself, and how a page it has taken apart becomes an `ImportedSlide`. Markdown
 * text is translated by the same translation as plain Markdown (CLI-004), with `$` read as math.
 */
import { importMarkdownMarks } from '../../core/notes/external-markdown-marks'
import { escapeText } from '../emit'
import {
  ImportError,
  type ImportedElement,
  type ImportedSlide,
  type ImportedSlot,
  type ImportWarning,
} from '../ir'
import {
  type ImportWarningArgs,
  type ImportWarningCode,
  type ImportWarningParamsArg,
  importWarning,
} from '../warnings'
import type { SlideFormat } from './detect'

/** A run of columns as the input wrote it: each column's Markdown and its share of the width. */
interface ColumnsPart {
  readonly kind: 'columns'
  readonly columns: readonly { readonly weight?: number; readonly text: string }[]
}

export type PagePart = { readonly kind: 'markdown'; readonly text: string } | ColumnsPart

/** A page taken apart by its reader, still in Markdown. */
export interface PageDraft {
  /** The Koma layout the page names (`cover`, `section`). */
  layout?: string
  /** The title heading's Markdown, without its `#`. */
  title?: string
  /** Further frames by name with one line of Markdown each (`subtitle`, `authors`, `date`). */
  frames: { name: string; text: string }[]
  parts: PagePart[]
  /** Presenter notes, in Markdown. */
  notes: string[]
}

export const emptyDraft = (): PageDraft => ({ frames: [], parts: [], notes: [] })

/** A slide tool's Markdown, or the Markdown inside an HTML slide show (IO-018). */
type ReadingFormat = SlideFormat | 'reveal' | 'remark'

const LABELS: Record<ReadingFormat, string> = {
  marp: 'Marp',
  slidev: 'Slidev',
  quarto: 'Quarto',
  reveal: 'Reveal.js',
  remark: 'remark',
}

// A line of Koma the reader wrote itself stands in the Markdown as this mark until translated.
const RAW = /(\d+)/g

export class Reading {
  readonly format: ReadingFormat
  readonly label: string
  readonly warnings: ImportWarning[] = []
  /** The 1-based page being read; undefined while reading the whole document's settings. */
  page: number | undefined
  readonly #raw: string[] = []
  readonly #said = new Set<string>()

  constructor(format: ReadingFormat) {
    this.format = format
    this.label = LABELS[format]
  }

  /** Records what is not carried, by its code (IO-023), once per page and summary. */
  warn<C extends ImportWarningCode>(code: C, ...params: ImportWarningParamsArg<C>): void {
    const args: ImportWarningArgs<C> = [...params, this.page]
    const warning = importWarning(code, ...args)
    const key = `${this.page ?? 0}\u0000${warning.summary}`
    if (this.#said.has(key)) return
    this.#said.add(key)
    this.warnings.push(warning)
  }

  /** A mark standing for one line of Koma, which the translation leaves as it is. */
  keep(koma: string): string {
    this.#raw.push(koma)
    return `${this.#raw.length - 1}`
  }

  /** Markdown as Koma source, refusing typography Koma cannot show (CLI-004). */
  translate(markdown: string): string {
    const flavour = this.format === 'quarto' ? 'pandoc' : 'gfm'
    const koma = importMarkdownMarks(markdown, flavour, { math: true })
    if (koma === undefined)
      throw new ImportError(
        'unsupported-typography',
        `page ${this.page ?? 1}: the requested typography has no equivalent in Koma`,
        this.format,
      )
    return koma.replace(RAW, (_, index: string) => this.#raw[Number(index)] ?? '')
  }

  /** One line of Markdown, such as a title, as Koma text on one line. */
  inline(markdown: string): string {
    return this.translate(markdown.replace(/\s*\n\s*/g, ' ').trim())
  }
}

const trimBlank = (text: string) => text.replace(/^(?:[ \t]*\n)+/, '').replace(/\s+$/, '')

/** Notes as the body of a Koma notes block: translated where it can be, else as plain text. */
function notesSource(notes: readonly string[], reading: Reading): string | undefined {
  const text = notes.map(trimBlank).filter(Boolean).join('\n\n')
  if (!text) return undefined
  let body: string
  try {
    body = reading.translate(text)
  } catch {
    body = text
      .split(/\n{2,}/)
      .map(escapeText)
      .join('\n\n')
  }
  // A line that would close the notes, break the page or open an unspoken block stays text.
  body = body.replace(/^("""|\+{3,}|\[\[|\]\])([ \t]*)$/gm, '\\$1$2')
  return `"""\n${body}\n"""`
}

function partElements(parts: readonly PagePart[], reading: Reading): ImportedElement[] {
  const elements: ImportedElement[] = []
  for (const part of parts) {
    if (part.kind === 'markdown') {
      const source = trimBlank(reading.translate(part.text))
      if (source) elements.push({ kind: 'koma', source })
      continue
    }
    elements.push({
      kind: 'columns',
      columns: part.columns.map(({ weight, text }) => {
        const source = trimBlank(reading.translate(text))
        return {
          ...(weight === undefined ? {} : { weight }),
          elements: source ? [{ kind: 'koma' as const, source }] : [],
        }
      }),
    })
  }
  return elements
}

/**
 * A page as the imported form: the title and named frames in theirs, the body in `[main:]` when
 * the page has a title (so nothing flows over the frames), and the notes last.
 */
export function slideOf(draft: PageDraft, reading: Reading): ImportedSlide {
  const slots: ImportedSlot[] = []
  const line = (text: string): ImportedElement => ({ kind: 'koma', source: reading.inline(text) })
  if (draft.title?.trim()) slots.push({ name: 'title', elements: [line(draft.title)] })
  for (const frame of draft.frames)
    if (frame.text.trim()) slots.push({ name: frame.name, elements: [line(frame.text)] })
  const body = partElements(draft.parts, reading)
  const framed = slots.length > 0 && draft.layout !== 'cover' && draft.layout !== 'section'
  if (framed && body.length) slots.push({ name: 'main', elements: body })
  const flow = framed ? [] : body
  const notes = notesSource(draft.notes, reading)
  if (notes) flow.push({ kind: 'koma', source: notes })
  return {
    ...(draft.layout ? { layout: draft.layout } : {}),
    ...(slots.length ? { slots } : {}),
    elements: flow,
  }
}

/** A cover whose body is one line under its title: that line is the cover's subtitle. */
export function liftSubtitle(draft: PageDraft): void {
  if (draft.layout !== 'cover' || draft.parts.length !== 1) return
  const [part] = draft.parts
  if (part?.kind !== 'markdown') return
  const lines = part.text.split('\n').filter((line) => line.trim())
  const [only] = lines
  if (lines.length !== 1 || !only || /^\s*(?:[#>|\-*+]|\d+[.)]|```|~~~|\$\$|)/.test(only)) return
  draft.frames.unshift({ name: 'subtitle', text: only.trim() })
  draft.parts = []
}
