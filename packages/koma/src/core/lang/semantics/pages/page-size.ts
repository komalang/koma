/** A page's size in logical pixels: the space boxes are placed in (FMT-008). */
export interface PageSize {
  readonly width: number
  readonly height: number
  /** The size as written, as CSS lengths, for paper and lengths in mm, cm or in (PAGE-005). */
  readonly print?: { readonly width: string; readonly height: string }
  /** What the page is for, from the deck's `kind` and never from its size; a slide when not given (PAGE-003). */
  readonly kind?: DocumentType
}

/** A slide is presented; an article is read page after page; a poster is viewed whole (PAGE-003). */
export type DocumentType = 'slide' | 'article' | 'poster'

/** Logical pixels per inch, as CSS has it (PAGE-002). */
const PX_PER_INCH = 96

/** Length units a size may be written in, in logical pixels each. */
const UNITS: Record<string, number> = {
  px: 1,
  in: PX_PER_INCH,
  mm: PX_PER_INCH / 25.4,
  cm: PX_PER_INCH / 2.54,
}

/** Screen ratios, in logical pixels (PAGE-001). */
const SCREENS: Record<string, PageSize> = {
  '16:9': { width: 1920, height: 1080 },
  '4:3': { width: 1440, height: 1080 },
}

/** Paper sizes, upright, in millimetres; B sizes are ISO's (PAGE-001). */
const PAPER: Record<string, readonly [number, number]> = {
  a5: [148, 210],
  a4: [210, 297],
  a3: [297, 420],
  a2: [420, 594],
  a1: [594, 841],
  a0: [841, 1189],
  b5: [176, 250],
  b4: [250, 353],
  letter: [215.9, 279.4],
}

/** The kinds a document's `type` setting names, each in one spelling (PAGE-003). */
export const DOCUMENT_TYPES: readonly DocumentType[] = ['slide', 'article', 'poster']

/** The kind a `type` setting names; undefined otherwise. */
export const readDocumentType = (text: string): DocumentType | undefined => {
  const value = text.trim()
  return DOCUMENT_TYPES.find((kind) => kind === value)
}

/** The page at `size` with the document's kind; a slide when the kind is not set (PAGE-003). */
export const withKind = (size: PageSize, kind: string | undefined): PageSize => ({
  ...size,
  kind: (kind !== undefined && readDocumentType(kind)) || 'slide',
})

/**
 * The sizes each kind usually has, offered first and in this order (PAGE-001); the first is the
 * one an article or a poster takes when its document writes no size (PAGE-003).
 */
export const KIND_SIZES: Readonly<Record<DocumentType, readonly string[]>> = {
  slide: ['16:9', '4:3'],
  article: ['A4', 'A4 landscape', 'letter', 'A5'],
  poster: ['A0', 'A1', 'A2'],
}

/** Whether `size` is paper, printed at its length, rather than a screen's pixels (PAGE-001). */
export const isPaper = (size: PageSize): boolean => size.print !== undefined

const LENGTH = /^(\d+(?:\.\d+)?)\s*(px|in|mm|cm)?$/i

/** A length such as `841mm` or `1080` (logical pixels): in logical pixels, and as written. */
function lengthOf(text: string): { px: number; written: string; unit: string } | undefined {
  const match = LENGTH.exec(text.trim())
  if (!match) return undefined
  const unit = (match[2] ?? 'px').toLowerCase()
  const px = Number(match[1]) * (UNITS[unit] ?? 1)
  return px > 0 ? { px: Math.round(px), written: `${match[1]}${unit}`, unit } : undefined
}

/**
 * The page a deck's `size` names (PAGE-001, PAGE-002): a screen ratio
 * (`16:9`), a paper size with an optional orientation (`A4 landscape`), or
 * two lengths (`1189mm x 841mm`, `1080 x 1920`). Undefined when it names
 * none of these (PAGE-007).
 */
export function readPageSize(text: string): PageSize | undefined {
  const value = text.trim()
  return SCREENS[value] ?? paperSize(value) ?? lengthsSize(value)
}

/** A paper name with an optional orientation, upright by default: `A4`, `A4 landscape`. */
function paperSize(value: string): PageSize | undefined {
  const [name = '', orientation = 'portrait', ...rest] = value.toLowerCase().split(/\s+/)
  const paper = PAPER[name]
  if (!paper || rest.length > 0 || (orientation !== 'portrait' && orientation !== 'landscape')) {
    return undefined
  }
  const [short, long] = paper
  const [width, height] = orientation === 'portrait' ? [short, long] : [long, short]
  return {
    width: Math.round(width * (UNITS.mm as number)),
    height: Math.round(height * (UNITS.mm as number)),
    print: { width: `${width}mm`, height: `${height}mm` },
  }
}

/**
 * Two lengths, `1189mm x 841mm` or `1080 x 1920`. Lengths in pixels are a
 * screen's; in mm, cm or in they are paper's and print at that size.
 */
function lengthsSize(value: string): PageSize | undefined {
  const sides = value.split(/\s*[x×]\s*/i)
  if (sides.length !== 2) return undefined
  const [width, height] = sides.map((side) => (side ? lengthOf(side) : undefined))
  if (!width || !height) return undefined
  const size = { width: width.px, height: height.px }
  if (width.unit === 'px' && height.unit === 'px') return size
  return { ...size, print: { width: width.written, height: height.written } }
}
