/**
 * Slot inference for presentations (IO-021): from the placeholders a PowerPoint or OpenDocument
 * reader recorded, a Koma layout for each page and the slots its content fills. A title
 * placeholder is `[title:]`, body and picture placeholders `[main:]` (side by side as `[col:]`),
 * a title page a `cover`, a section header a `section`. Each plan has a confidence; below
 * `PLAN_THRESHOLD` the page keeps its elements in the flow, as the reader gave them, with a
 * warning. Pure and deterministic: the same deck always gives the same plans.
 */
import { flowOnly, type PagePlan, type SlotContext, type SlotInference } from './emit'
import type {
  ImportedColumn,
  ImportedDeck,
  ImportedElement,
  ImportedFrame,
  ImportedPlaceholder,
  ImportedPlaceholderRole,
  ImportedSlide,
  ImportedSlot,
  ImportedText,
  ImportWarning,
} from './ir'
import { importWarning } from './warnings'

/** A plan at or above this confidence is taken; below it, the page stays in the flow. */
export const PLAN_THRESHOLD = 0.75

/** The confidence of each rule (IO-021). */
const CONFIDENCE = {
  /** The input's own layout is a title slide (PowerPoint's `title`). */
  namedCover: 0.95,
  /** The input's own layout is a section header (PowerPoint's `secHead`). */
  namedSection: 0.93,
  /** A title with only a subtitle under it: a title page rather than a page without a body. */
  titleAndSubtitle: 0.92,
  /** One title, at most one subtitle, and one body area or none. */
  titleAndBody: 0.9,
  /** Body areas whose frames stand apart in clean columns, each a stack. */
  framedColumns: 0.9,
  /** Two body areas without frames on a layout the input names two-column. */
  namedColumns: 0.85,
  /** Several body areas without frames on any other layout: their places are unknown. */
  unplacedAreas: 0.4,
  /** Body areas whose frames overlap or form no columns. */
  tangledAreas: 0.4,
  /** More than one title or subtitle placeholder. */
  repeatedHeadings: 0.3,
} as const

/** PowerPoint's layouts with two side-by-side content placeholders. */
const TWO_COLUMN_LAYOUTS = new Set(['twoObj', 'twoColTx', 'twoTxTwoObj', 'objTx', 'txAndObj'])
/** More areas side by side than this are not taken for columns. */
const MAX_COLUMNS = 4

interface Area {
  readonly role: ImportedPlaceholderRole
  readonly elements: readonly ImportedElement[]
  readonly frame?: ImportedFrame
}

/** Why a page's layout is not clear, as its warning's code says it (IO-023). */
type Unclear =
  | { readonly code: 'layout-unplaced-areas' | 'layout-tangled-areas'; readonly count: number }
  | { readonly code: 'layout-repeated-headings' }

interface Candidate {
  readonly confidence: number
  readonly plan: PagePlan
  /** Why the confidence is below the threshold, for the warning; none when it is not. */
  readonly unclear?: Unclear
}

/** The placeholders, if they are runs in order inside the page's elements; else none. */
function validRuns(slide: ImportedSlide): readonly ImportedPlaceholder[] {
  const runs = slide.placeholders ?? []
  let end = 0
  for (const run of runs) {
    const ok =
      Number.isInteger(run.start) &&
      Number.isInteger(run.count) &&
      run.count > 0 &&
      run.start >= end &&
      run.start + run.count <= slide.elements.length
    if (!ok) return []
    end = run.start + run.count
  }
  return runs
}

/** The page's areas, its unplaced elements outside any placeholder, and its free boxes. */
function partition(slide: ImportedSlide, runs: readonly ImportedPlaceholder[]) {
  const areas: Area[] = []
  const loose: ImportedElement[] = []
  const free: ImportedElement[] = []
  let at = 0
  const outside = (until: number) => {
    for (; at < until; at++) {
      const element = slide.elements[at]
      if (element) (element.kind === 'box' ? free : loose).push(element)
    }
  }
  for (const run of runs) {
    outside(run.start)
    const elements = slide.elements.slice(run.start, run.start + run.count)
    areas.push({ role: run.role, elements, ...(run.frame && { frame: run.frame }) })
    at = run.start + run.count
  }
  outside(slide.elements.length)
  return { areas, loose, free }
}

const textOf = (elements: readonly ImportedElement[]): ImportedText =>
  elements.flatMap((element, index) => {
    const text = element.kind === 'heading' || element.kind === 'paragraph' ? element.text : []
    return index > 0 && text.length ? [{ text: '\n' }, ...text] : text
  })

/** A title area's text as one paragraph, so the slot is written on its line. */
function titleSlot(name: string, area: Area): ImportedSlot {
  const plain = area.elements.every((e) => e.kind === 'heading' || e.kind === 'paragraph')
  const elements: readonly ImportedElement[] = plain
    ? [{ kind: 'paragraph', text: textOf(area.elements) }]
    : area.elements
  return { name, elements }
}

const plainOf = (element: ImportedElement) =>
  element.kind === 'paragraph'
    ? element.text
        .map((run) => run.text)
        .join('')
        .trim()
    : undefined

const MONTH =
  '(?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|June?|July?|Aug(?:ust)?|Sep(?:t(?:ember)?)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)\\.?'
/** A paragraph that is a date and nothing else, in a common written form. */
const DATE_FORMS = [
  '\\d{4}-\\d{1,2}-\\d{1,2}',
  '\\d{4}/\\d{1,2}/\\d{1,2}',
  '\\d{4}\\.\\d{1,2}\\.\\d{1,2}',
  '\\d{4}年\\d{1,2}月(?:\\d{1,2}日)?',
  `${MONTH} \\d{1,2},? \\d{4}`,
  `\\d{1,2} ${MONTH},? \\d{4}`,
  `${MONTH} \\d{4}`,
]
const DATE = new RegExp(`^(?:${DATE_FORMS.join('|')})$`, 'i')

/**
 * A cover's slots: the title, then the subtitle's paragraphs, of which one that is the deck's
 * author exactly is `authors` and one that is only a date is `date`. Nothing else is guessed.
 */
function coverSlots(title: Area | undefined, subtitle: Area | undefined, deck: ImportedDeck) {
  const author = deck.metadata.author?.trim()
  const kept: ImportedElement[] = []
  const authors: ImportedElement[] = []
  const date: ImportedElement[] = []
  for (const element of subtitle?.elements ?? []) {
    const plain = plainOf(element)
    if (plain && author && plain === author) authors.push(element)
    else if (plain && DATE.test(plain)) date.push(element)
    else kept.push(element)
  }
  const slots: ImportedSlot[] = []
  if (title) slots.push(titleSlot('title', title))
  if (kept.length) slots.push({ name: 'subtitle', elements: kept })
  if (authors.length) slots.push({ name: 'authors', elements: authors })
  if (date.length) slots.push({ name: 'date', elements: date })
  return slots
}

const overlap = (a0: number, a1: number, b0: number, b1: number) =>
  Math.max(0, Math.min(a1, b1) - Math.max(a0, b0))

// A frame's extent on one axis; a frame without a size is a point.
const span = (frame: ImportedFrame, axis: 'x' | 'y') =>
  axis === 'x' ? [frame.x, frame.x + (frame.w ?? 0)] : [frame.y, frame.y + (frame.h ?? 0)]

/** Whether two frames share more than a tenth of the smaller one's extent on an axis. */
function share(a: ImportedFrame, b: ImportedFrame, axis: 'x' | 'y') {
  const [a0 = 0, a1 = 0] = span(a, axis)
  const [b0 = 0, b1 = 0] = span(b, axis)
  const smaller = Math.min(a1 - a0, b1 - b0)
  return smaller > 0 && overlap(a0, a1, b0, b1) > smaller * 0.1
}

/**
 * Framed areas as columns, left to right, each a stack top to bottom: areas whose extents share
 * width are one column. Undefined when two areas overlap on the page or a column's area shares
 * width with another column's, as in a grid that is not one.
 */
function columnsOf(areas: readonly (Area & { frame: ImportedFrame })[]) {
  for (const [i, a] of areas.entries())
    for (const b of areas.slice(i + 1))
      if (share(a.frame, b.frame, 'x') && share(a.frame, b.frame, 'y')) return
  const columns: (Area & { frame: ImportedFrame })[][] = []
  for (const area of [...areas].sort((a, b) => a.frame.x - b.frame.x || a.frame.y - b.frame.y)) {
    const column = columns.find((stack) =>
      stack.some((other) => share(area.frame, other.frame, 'x')),
    )
    if (column) column.push(area)
    else columns.push([area])
  }
  for (const [i, column] of columns.entries())
    for (const other of columns.slice(i + 1))
      if (column.some((a) => other.some((b) => share(a.frame, b.frame, 'x')))) return
  return columns.map((stack) => [...stack].sort((a, b) => a.frame.y - b.frame.y))
}

/** Columns' widths as weights, left out when they are near equal. */
function weighted(stacks: readonly (readonly Area[])[]): ImportedColumn[] {
  const widths = stacks.map((stack) => Math.max(...stack.map((area) => area.frame?.w ?? 0)))
  const narrowest = Math.min(...widths)
  const even = narrowest <= 0 || Math.max(...widths) / narrowest < 1.2
  return stacks.map((stack, index) => {
    const elements = stack.flatMap((area) => area.elements)
    const weight = Number(((widths[index] ?? 0) / narrowest).toFixed(1))
    return even || weight === 1 ? { elements } : { weight, elements }
  })
}

/** The body areas arranged for `[main:]`, with how sure the arrangement is. */
function arrange(
  bodies: readonly Area[],
  sourceLayout: string | undefined,
): { confidence: number; elements: ImportedElement[]; unclear?: Unclear } {
  const flat = () => bodies.flatMap((area) => area.elements)
  if (bodies.length <= 1) return { confidence: 1, elements: flat() }
  const framed = bodies.filter((area): area is Area & { frame: ImportedFrame } => !!area.frame)
  if (framed.length < bodies.length) {
    if (bodies.length === 2 && sourceLayout && TWO_COLUMN_LAYOUTS.has(sourceLayout))
      return {
        confidence: CONFIDENCE.namedColumns,
        elements: [
          { kind: 'columns', columns: bodies.map((area) => ({ elements: area.elements })) },
        ],
      }
    return {
      confidence: CONFIDENCE.unplacedAreas,
      elements: flat(),
      unclear: { code: 'layout-unplaced-areas', count: bodies.length },
    }
  }
  const stacks = columnsOf(framed)
  if (!stacks || stacks.length > MAX_COLUMNS)
    return {
      confidence: CONFIDENCE.tangledAreas,
      elements: flat(),
      unclear: { code: 'layout-tangled-areas', count: bodies.length },
    }
  if (stacks.length === 1)
    return {
      confidence: CONFIDENCE.framedColumns,
      elements: stacks.flat().flatMap((area) => area.elements),
    }
  return {
    confidence: CONFIDENCE.framedColumns,
    elements: [{ kind: 'columns', columns: weighted(stacks) }],
  }
}

/** A page's areas by role, as the rules read them. */
interface Page {
  readonly title: Area | undefined
  readonly subtitle: Area | undefined
  readonly bodies: readonly Area[]
  /** Elements outside any placeholder and unplaced; they go in the body. */
  readonly loose: readonly ImportedElement[]
  /** Boxes placed freely; they keep their place on every layout. */
  readonly free: readonly ImportedElement[]
  readonly kind: string | undefined
  readonly deck: ImportedDeck
}

/** A title page: a cover has no body frame, so only a page with no body content is one. */
function cover(page: Page): Candidate | undefined {
  const { title, subtitle, bodies, loose, free, kind, deck } = page
  if (bodies.length > 0 || loose.length > 0) return
  const named = kind === 'title' && (title || subtitle)
  if (!named && !(title && subtitle)) return
  return {
    confidence: named ? CONFIDENCE.namedCover : CONFIDENCE.titleAndSubtitle,
    plan: { layout: 'cover', slots: coverSlots(title, subtitle, deck), flow: free },
  }
}

/** A section header: its title, and its one text area, if any, as the subtitle. */
function section(page: Page): Candidate | undefined {
  const { title, subtitle, bodies, loose, free, kind } = page
  const [body, ...more] = bodies
  if (kind !== 'secHead' || !title || subtitle || loose.length > 0 || more.length > 0) return
  if (body && body.role !== 'body') return
  const slots = [titleSlot('title', title), ...(body ? [titleSlot('subtitle', body)] : [])]
  return {
    confidence: CONFIDENCE.namedSection,
    plan: { layout: 'section', slots, flow: free },
  }
}

/** An ordinary page: the title and subtitle in their slots, the body areas in `[main:]`. */
function content(page: Page): Candidate {
  const { title, subtitle, bodies, loose, free, kind } = page
  const arranged = arrange(bodies, kind)
  const main = [...arranged.elements, ...loose]
  const slots: ImportedSlot[] = []
  if (title) slots.push(titleSlot('title', title))
  if (subtitle) slots.push(titleSlot('subtitle', subtitle))
  if (main.length) slots.push({ name: 'main', elements: main })
  return {
    confidence: Math.min(CONFIDENCE.titleAndBody, arranged.confidence),
    plan: { slots, flow: free },
    ...(arranged.unclear ? { unclear: arranged.unclear } : {}),
  }
}

function candidates(slide: ImportedSlide, context: SlotContext): Candidate[] {
  const { areas, loose, free } = partition(slide, validRuns(slide))
  const titles = areas.filter((area) => area.role === 'title')
  const subtitles = areas.filter((area) => area.role === 'subtitle')
  if (titles.length > 1 || subtitles.length > 1)
    return [
      {
        confidence: CONFIDENCE.repeatedHeadings,
        plan: flowOnly(slide, context),
        unclear: { code: 'layout-repeated-headings' },
      },
    ]
  const page: Page = {
    title: titles[0],
    subtitle: subtitles[0],
    bodies: areas.filter((area) => area.role === 'body' || area.role === 'picture'),
    loose,
    free,
    kind: slide.sourceLayout,
    deck: context.deck,
  }
  // In this order, so that of equally sure plans the more particular layout is taken.
  return [cover(page), section(page), content(page)].filter(
    (candidate): candidate is Candidate => candidate !== undefined,
  )
}

/**
 * Plans a page of a presentation (IO-021). A page without placeholders, or one whose reader named
 * its layout or slots, is left as the reader gave it; otherwise the most confident plan is taken
 * when it reaches `PLAN_THRESHOLD`, and below it the page flows as read, with a warning.
 */
export const planSlots: SlotInference = (slide, context) => {
  if (slide.layout || slide.slots?.length || !validRuns(slide).length)
    return flowOnly(slide, context)
  const ranked = candidates(slide, context).sort((a, b) => b.confidence - a.confidence)
  const [best] = ranked
  if (best && best.confidence >= PLAN_THRESHOLD) return best.plan
  return {
    ...flowOnly(slide, context),
    warnings: [unclearWarning(best?.unclear, context.page)],
  }
}

/** The `layout` warning for a page planned below the threshold, by why (IO-021, IO-023). */
function unclearWarning(unclear: Unclear | undefined, page: number): ImportWarning {
  if (!unclear) return importWarning('layout-no-placeholders', page)
  if (unclear.code === 'layout-repeated-headings') return importWarning(unclear.code, page)
  return importWarning(unclear.code, { count: unclear.count }, page)
}

/** The formats whose readers record placeholders, which slot inference plans. */
const PLANNED_FORMATS: ReadonlySet<string> = new Set(['pptx', 'odp'])

/** The slot inference for a deck: planned for presentations, the reader's own flow otherwise. */
export const slotInferenceFor = (deck: ImportedDeck): SlotInference =>
  PLANNED_FORMATS.has(deck.format.id) ? planSlots : flowOnly
