/**
 * Page layout slots and their placement, in percent of the page (LANG-010).
 *
 * A page uses its `layout` setting, then the deck setting, else its kind's: `content` for slides,
 * `blank` for a document or a poster (PAGE-004). It is never guessed
 * from what the page holds, so adding a line of text never moves anything.
 */

import type { Finding, FindingCode } from '../core'
import { themeGridsOf } from '../css/theme-grid'
import { SLOT_NAMES } from '../parser/tag'
import {
  type Attr,
  attr,
  isContainer,
  isNode,
  type Node,
  nodes,
  pct,
  text,
  walk,
  word,
} from '../tree'
import { builtinKomaTag } from './koma-tags'
import type { CustomKomaLayouts } from './pages/koma-layouts'
import { isThemeDeclarationKey, type Padding, paddingBox } from './pages/page-padding'
import type { DocumentType } from './pages/page-size'

type Rect = readonly [x: number, y: number, w: number, h: number]

const pageSlots = new WeakMap<Node, readonly string[]>()
const elementSlots = new WeakMap<Node, string>()
/** The layout slot actually assigned to this source element, if any. */
export const resolvedKomaSlot = (element: Node): string | undefined => elementSlots.get(element)
const astrayElements = new WeakSet<Node>()
/**
 * Whether this element names a slot its layout lacks and, having no geometry of its own, was put
 * in the diagnostic place. Drawn under the layout's own fields so it never takes their clicks.
 */
export const astrayKomaElement = (element: Node): boolean => astrayElements.has(element)
/** Effective fields after resolution, including a diagnostic fallback to built-in content. */
export const resolvedPageSlots = (page: Node): readonly string[] | undefined => pageSlots.get(page)

/**
 * A footer whose place and height are not set (THM-011, THM-024): it stands in the page's footer
 * band, at its layout frame's left edge and width, and grows upward with its text as the band
 * does, up to the band's `max-height`. `bottom` is its frame's bottom, in percent of the page.
 */
export interface GrowingFrame {
  readonly bottom: number
}
const growingFrames = new WeakMap<Node, GrowingFrame>()

/**
 * The frames the theme's grid places on their page (THM-023): written in a frame the layout's
 * grid gives a row, with neither y nor h, so the grid, not the sample, sets where they stand.
 */
const gridFrames = new WeakSet<Node>()
/** Whether the theme's layout grid places this element. */
export const resolvedGridFrame = (element: Node): boolean => gridFrames.has(element)
const sizedGridFrames = new WeakSet<Node>()
/** Whether a grid frame keeps the height its source writes in its row (THM-023). */
export const resolvedGridHeight = (element: Node): boolean =>
  gridFrames.has(element) && sizedGridFrames.has(element)
/** Where this element's frame is held, when it grows upward from its layout's frame. */
export const resolvedGrowingFrame = (element: Node): GrowingFrame | undefined =>
  growingFrames.get(element)

/** The frames that grow upward from their bottom edge when the source sets no place or height. */
const GROWS_UP = new Set(['footer'])

/** Put a footer in the footer band, its frame's bottom kept for whatever reads it. */
function growUp(k: Node, [, y, , h]: Rect) {
  growingFrames.set(k, { bottom: y + h })
}

/**
 * A content page's header and body, on 1920 × 1080, from the type's own lines: the label at
 * 56 px (28 px type), the title at 99 px for one line (72 px at 1.1), the subtitle at 199 px for
 * one line (40 px at 1.25, 54 px kept), and the body a theme gap (48 px) below it, from 300 px
 * to 950 px. The subtitle defaults to one short line. More space is an explicit geometry edit,
 * never another page role or an automatic text rewrite. Pages of the same layout start their
 * body at one place unless their source explicitly changes it; subtitles are never shrunk.
 */
const HEADS = {
  label: [5, 5.19, 90, 2.87],
  title: [5, 9.17, 90, 7.78],
  subtitle: [5, 18.43, 90, 5],
} as const satisfies Record<string, Rect>
const BODY: Rect = [5, 27.78, 90, 60.19]
/**
 * Where a footer goes on a layout that declares none: at the left, its bottom on the page
 * number's, 3% above the page's edge, so one line of it is on the page number's line.
 */
const FOOTER: Rect = [5, 89.5, 68, 7.5]

export const PAGE_LAYOUT_FRAMES: Readonly<Record<string, Readonly<Record<string, Rect>>>> = {
  cover: {
    label: [8, 19, 84, 6],
    title: [8, 25, 84, 22],
  },
  section: { label: [8, 34, 84, 6], title: [8, 39, 84, 22], subtitle: [8, 62, 84, 12] },
  content: { ...HEADS, main: BODY },
  // A page with no frames: what it holds is placed with x and y.
  blank: {},
}
export const DEFAULT_PAGE_LAYOUT = 'content'
/**
 * The layout a page takes when neither it nor its deck names one (PAGE-004): a slide's is the
 * content layout; a document's and a poster's pages have no frames, and what they hold flows
 * from the top of the page's padding (LANG-008).
 */
export const defaultLayoutFor = (kind: DocumentType | undefined): string =>
  kind === 'article' || kind === 'poster' ? 'blank' : DEFAULT_PAGE_LAYOUT
/**
 * Slots a layout stacks rather than fixes (LANG-010): each written one takes its height from where
 * the one before it ended, so a field not written keeps no room. A cover's subtitle stands
 * under its title; its authors, affiliations and date below it, never higher than their
 * top and never over what stands above them. Each keeps its own height whatever its text, so a
 * line added in one never moves another.
 */
const STACKS: Readonly<
  Record<
    string,
    readonly { top: number; slots: [name: string, height: number, gapBefore?: number][] }[]
  >
> = {
  cover: [
    {
      top: 48,
      slots: [['subtitle', 12]],
    },
    {
      top: 72,
      slots: [
        ['authors', 5],
        ['affiliations', 6.5],
        ['date', 4.5, 1],
      ],
    },
  ],
}
/** The slots a layout offers, fixed and stacked, in the order a page is read. */
export const slotsForPageLayout = (name: string, layouts?: CustomKomaLayouts): string[] => {
  const custom = customLayout(name, layouts)
  if (custom) return Object.keys(custom)
  const fixed = Object.keys(
    Object.hasOwn(PAGE_LAYOUT_FRAMES, name) ? (PAGE_LAYOUT_FRAMES[name] ?? {}) : {},
  )
  const stacked = (Object.hasOwn(STACKS, name) ? (STACKS[name] ?? []) : []).flatMap((s) =>
    s.slots.map(([slot]) => slot),
  )
  const main = fixed.filter((slot) => slot === 'main')
  return [...fixed.filter((slot) => slot !== 'main'), ...stacked, ...main]
}
const STACK_X = 8
const STACK_W = 84
/**
 * Where a deck's logo goes on every layout, and the room kept before it (LANG-025): a heading
 * that would meet it ends that much before it. Tuning values, not part of the language.
 */
export const LOGO_PLACE: Rect = [80, 5.19, 15, 11.76]
const LOGO_GAP = 3

/** The layout's frames with room made for the logo: those that would meet it end before it. */
function roomForLogo(
  frames: Readonly<Record<string, Rect>>,
  headingsOnly = false,
): Record<string, Rect> {
  const [lx, ly, , lh] = LOGO_PLACE
  const end = lx - LOGO_GAP
  return Object.fromEntries(
    Object.entries(frames).map(([slot, [x, y, w, h]]) => {
      const heading = slot === 'label' || slot === 'title' || slot === 'subtitle'
      const meets =
        (!headingsOnly || heading) && x < end && y < ly + lh && ly < y + h && x + w > end
      return [slot, meets ? [x, y, end - x, h] : [x, y, w, h]]
    }),
  )
}
/** Where a slot that the layout lacks is put, so it still shows and can be moved. */
const ASTRAY: Rect = [30, 30, 40, 40]

const GEOMETRY = ['x', 'y', 'w', 'h'] as const

/**
 * The layout's default slot rectangles, in page percentages. Fixed slots are followed by the
 * optional stacked slots that are present, in layout order. The logo flag has already been
 * settled from the page and deck; it reserves room but does not add a logo slot. No source,
 * node, explicit geometry or input set is changed. An unknown name uses the default layout;
 * the caller that resolves a document owns its diagnostics.
 */
export function resolvedSlotFrames(
  name: string,
  presentSlots: ReadonlySet<string | undefined>,
  logo = false,
  layouts?: CustomKomaLayouts,
): Readonly<Record<string, Rect>> {
  const custom = customLayout(name, layouts)
  if (custom) {
    const frames = Object.fromEntries(
      Object.entries(custom).map(([slot, frame]) => [slot, [...frame] as Rect]),
    )
    return logo ? roomForLogo(frames, true) : frames
  }
  const layout = Object.hasOwn(PAGE_LAYOUT_FRAMES, name) ? name : DEFAULT_PAGE_LAYOUT
  const stacked: Record<string, Rect> = {}
  let end = 0
  for (const { top, slots } of STACKS[layout] ?? []) {
    let y = Math.max(top, end > 0 ? end + 1 : 0)
    let placed = false
    for (const [slot, h, gap = 0] of slots) {
      if (!presentSlots.has(slot)) continue
      if (placed) y += gap
      stacked[slot] = [STACK_X, y, STACK_W, h]
      y += h
      placed = true
    }
    if (y > top) end = y
  }
  const laid = { ...(PAGE_LAYOUT_FRAMES[layout] ?? {}), ...stacked }
  return logo ? roomForLogo(laid) : laid
}

/**
 * Gives each slot on a page its place: its own `x y w h` where written, else the layout's,
 * ending before the logo when the page shows one (LANG-025).
 */
export function placeSlots(
  page: Node,
  findings: Finding[],
  deckLayout?: string,
  logo = false,
  layouts?: CustomKomaLayouts,
  /** The page's padding on a layout (LANG-008); the slide kind's own where not given. */
  padding: (layout: string) => Padding = () => DEFAULT_PADDING,
): void {
  const say = (code: FindingCode, at: Node, detail: string) =>
    findings.push(
      at.line === undefined
        ? { level: 'warning', code, detail }
        : { level: 'warning', code, line: at.line, detail },
    )
  let name = text(page, 'layout') ?? deckLayout
  if (!name || (!Object.hasOwn(PAGE_LAYOUT_FRAMES, name) && !customLayout(name, layouts))) {
    if (name) say('unknown-layout', page, name)
    name = DEFAULT_PAGE_LAYOUT
  }
  const knownFields = new Set(
    Object.entries(layouts ?? {}).flatMap(([layout, slots]) =>
      isThemeDeclarationKey(layout) ? [] : Object.keys(slots),
    ),
  )
  const currentFields = new Set(slotsForPageLayout(name, layouts))
  for (const owner of nodes(page)) {
    // Only authored page-level fields count. An explicit body owns its nested content.
    const fields = !owner.src && text(owner, 'role') === 'flow' ? nodes(owner) : [owner]
    for (const field of fields) {
      const explicit = text(field, 'slot')
      const elementName = text(field, 'name')
      const slot = explicit ?? elementName
      const builtin = elementName ? builtinKomaTag(elementName) : undefined
      // A free-standing built-in figure/table/box is not asking for a same-named slot
      // merely because another layout happens to declare one.
      const free =
        !explicit &&
        builtin &&
        !builtin.defaultSlot &&
        (elementName === 'line' || attr(field, 'x') || attr(field, 'y'))
      if (
        field.src &&
        !free &&
        slot &&
        !SLOT_NAMES.has(slot) &&
        knownFields.has(slot) &&
        !currentFields.has(slot)
      )
        say('slot-not-in-layout', field, `${name}>${slot}`)
    }
  }
  const custom = customLayout(name, layouts)
  const applied = custom && prepareCustomSlots(page, custom, findings, name)
  const context = custom && !applied ? undefined : layouts
  if (custom && !applied) name = DEFAULT_PAGE_LAYOUT
  pageSlots.set(page, slotsForPageLayout(name, context))
  // The page says the layout it is drawn with, its own, the deck's, or the default.
  if (text(page, 'layout') !== name) setAttr(page, 'layout', word(name))
  const written = new Set(
    nodes(page)
      .filter(isContainer)
      .map((k) => text(k, 'slot') ?? text(k, 'name')),
  )
  const frames = resolvedSlotFrames(name, written, logo, context)
  const seen = new Set<string>()
  let placedInGrid = false
  const inGrid: Node[] = []
  // The frames the layout's grid places (THM-023).
  const grids = applied ? themeGridsOf(context) : {}
  const grid = Object.hasOwn(grids, name) ? grids[name] : undefined
  for (const k of nodes(page).filter(isContainer)) {
    elementSlots.delete(k)
    gridFrames.delete(k)
    if (!k.src && text(k, 'role') === 'flow') {
      placePageFlow(k)
      // Where the flow meets a frame written on the page, what it holds may lie under it.
      const area = flowArea(k, padding(name))
      const under = nodes(page).some((frame) => {
        const slot = text(frame, 'slot') ?? text(frame, 'name') ?? ''
        const rect = frame.src && isContainer(frame) && Object.hasOwn(frames, slot) && frames[slot]
        return !!rect && overlaps(area, writtenRect(frame, rect))
      })
      if (under)
        // A run of bare text is a box in this flow as much as a written one (LANG-008).
        for (const child of nodes(k).filter((c) => !!c.src || c.generated === 'unplaced-text'))
          say('flow-over-slots', child, `${name}>${text(child, 'name') ?? 'box'}`)
      continue
    }
    const explicit = text(k, 'slot')
    const slot = explicit ?? text(k, 'name')
    if (!slot || text(k, 'role') === 'notes') continue
    const frame = Object.hasOwn(frames, slot) ? frames[slot] : undefined
    if (applied && frame) {
      // `findings` holds the projection's and this page's own: a written slot has its line.
      if (
        seen.has(slot) &&
        !findings.some((f) => f.code === 'duplicate-slot' && f.line === k.line && f.detail === slot)
      )
        say('duplicate-slot', k, slot)
      seen.add(slot)
      // New field names remain generic boxes, never inferred heading semantics.
      if (!text(k, 'role')) setAttr(k, 'role', word('slot'))
    }
    // A main frame made for loose text that turned out to be only footnotes has nothing to place.
    if (!frame && slot === 'main' && !k.src && k.children.every((c) => !isNode(c) && !c.trim())) {
      page.children = page.children.filter((c) => c !== k)
      continue
    }
    // An explicit footer is optional on every layout. Its text determines its height;
    // source geometry and a theme's declared footer frame still take precedence.
    // A frame that grows upward keeps its bottom where the layout puts it, unless the source
    // places it or sets its height (THM-011).
    const grows = GROWS_UP.has(slot) && attr(k, 'y') === undefined && attr(k, 'h') === undefined
    growingFrames.delete(k)
    if (!frame && slot === 'footer') {
      elementSlots.set(k, slot)
      const tall = attr(k, 'h')
      place(k, FOOTER)
      if (tall === undefined) k.attrs = k.attrs.filter(([key]) => key !== 'h')
      if (grows) growUp(k, FOOTER)
    } else if (!frame && (explicit || SLOT_NAMES.has(slot))) {
      say('slot-not-in-layout', k, `${name}>${slot}`)
      if (!k.attrs.some(([key]) => (GEOMETRY as readonly string[]).includes(key)))
        astrayElements.add(k)
      place(k, ASTRAY)
    } else if (frame) {
      elementSlots.set(k, slot)
      // A grid frame placed in the source leaves the grid, and the page's other grid frames then
      // stay at their samples too; one sized alone keeps its row at its
      // height (THM-023).
      if (grid?.includes(slot)) {
        if (attr(k, 'y') !== undefined) placedInGrid = true
        else inGrid.push(k)
        if (attr(k, 'y') === undefined && attr(k, 'h') !== undefined) sizedGridFrames.add(k)
        else sizedGridFrames.delete(k)
      }
      place(k, frame)
      if (grows) {
        // Its height follows its text; the frame's height is that of its one line.
        k.attrs = k.attrs.filter(([key]) => key !== 'h')
        growUp(k, frame)
      }
    }
  }
  if (!placedInGrid) for (const k of inGrid) gridFrames.add(k)
}

/** Checked theme frames override defaults by exact name, including the built-in page roles. */
function customLayout(name: string, layouts?: CustomKomaLayouts) {
  return layouts && !isThemeDeclarationKey(name) && Object.hasOwn(layouts, name)
    ? layouts[name]
    : undefined
}

/** Lift only a generated holder made entirely of authored layout fields. */
function prepareCustomSlots(
  page: Node,
  frames: Readonly<Record<string, Rect>>,
  findings: Finding[],
  name: string,
): boolean {
  const matches = (k: Node | string): k is Node =>
    isContainer(k) && !!k.src && Object.hasOwn(frames, text(k, 'slot') ?? text(k, 'name') ?? '')
  const generated = nodes(page).filter((k) => !k.src && text(k, 'role') === 'flow')
  const holders = generated.filter((k) => k.children.some(matches))
  const mixed = holders.find((k) => !k.children.every(matches))
  const say = (at: Node, reason: string) =>
    findings.push({
      level: 'warning',
      code: 'custom-layout-unresolved',
      ...(at.line === undefined ? {} : { line: at.line }),
      detail: `${name}: ${reason}`,
    })
  if (mixed) {
    say(
      mixed.children.find(matches) as Node,
      'custom fields mixed with root flow; existing flow retained',
    )
    return false
  }
  if (holders.length) {
    page.children = page.children.flatMap((k) =>
      isNode(k) && holders.includes(k) ? k.children : [k],
    )
    const start = (k: Node | string): number =>
      isNode(k) ? (k.src?.from ?? k.at?.from ?? Number.POSITIVE_INFINITY) : Number.POSITIVE_INFINITY
    page.children.sort((a, b) => start(a) - start(b))
  }
  // Explicit parents remain source owners even when a descendant's name matches a page field.
  for (const parent of nodes(page).filter((k) => k.src)) {
    for (const child of nodes(parent))
      walk(child, (nested) => {
        if (matches(nested)) say(nested, 'nested field retained in its authored parent')
        return undefined
      })
  }
  return true
}

/** The slide kind's own padding on 1920 × 1080: 96px above and below, 120px at the sides. */
const DEFAULT_PADDING: Padding = [
  (96 / 1080) * 100,
  (120 / 1920) * 100,
  (96 / 1080) * 100,
  (120 / 1920) * 100,
]

/**
 * The page's flow (LANG-008): the whole page, inside which the drawing keeps it to the page's
 * padding; the references, when the page has them, shorten it (LANG-024).
 */
function placePageFlow(k: Node) {
  place(k, [0, 0, 100, 100])
}

/** Where the flow stands: inside the page's padding, and above where its height ends. */
function flowArea(k: Node, padding: Padding): Rect {
  const [x, y, w, h] = paddingBox(padding)
  const tall = attr(k, 'h')
  const end = tall?.type === 'length' && tall.unit === '%' ? Math.min(y + h, tall.n) : y + h
  return [x, y, w, end - y]
}

/** A frame's rectangle with what its element writes for itself in % taken over it. */
function writtenRect(k: Node, frame: Rect): Rect {
  return frame.map((value, index) => {
    const own = attr(k, GEOMETRY[index] as string)
    return own?.type === 'length' && own.unit === '%' ? own.n : value
  }) as unknown as Rect
}

/** Whether two rectangles share any area, not only an edge. */
function overlaps([ax, ay, aw, ah]: Rect, [bx, by, bw, bh]: Rect): boolean {
  const EPSILON = 0.01
  return (
    Math.min(ax + aw, bx + bw) - Math.max(ax, bx) > EPSILON &&
    Math.min(ay + ah, by + bh) - Math.max(ay, by) > EPSILON
  )
}

function place(k: Node, [x, y, w, h]: Rect) {
  const frame = { x, y, w, h }
  const own = new Map(k.attrs.filter(([key]) => (GEOMETRY as readonly string[]).includes(key)))
  const rest = k.attrs.filter(([key]) => !(GEOMETRY as readonly string[]).includes(key))
  const at = rest.findIndex(
    ([key]) => key !== 'name' && key !== 'role' && key !== 'id' && key !== 'class',
  )
  const geometry: Attr[] = GEOMETRY.map((key) => [key, own.get(key) ?? pct(frame[key])])
  k.attrs = at < 0 ? [...rest, ...geometry] : [...rest.slice(0, at), ...geometry, ...rest.slice(at)]
}

function setAttr(n: Node, key: string, value: Attr[1]) {
  const at = n.attrs.findIndex(([k]) => k === key)
  if (at >= 0) n.attrs[at] = [key, value]
  else n.attrs.push([key, value])
}
