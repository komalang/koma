import { ident, parse } from 'css-tree'
import {
  drawnTextFontWeight,
  numericFontWeight,
  TEXT_FONT_FAMILIES,
  TEXT_FONT_WEIGHTS,
  type TextFontRole,
  textFontWeightRange,
} from '../../core/model/text-font-roles'
import { afterPaint, drawnTogether } from '../motion/drawn-together'
import { loadFace, TextFontError, type TextFontId } from './text-face-load'

export { TEXT_FONT_FAMILIES } from '../../core/model/text-font-roles'
export { TextFontError, type TextFontId } from './text-face-load'
/** A bundled face: sans has a Medium face, serif and mono Regular and Bold (THM-015). */
export const TEXT_FONT_FAILURE = 'koma-text-font-failure'
export const TEXT_FONT_READY = 'koma-text-font-ready'
/** Fired once per family and document when a named font is not on this computer (THM-013). */
export const FONT_UNAVAILABLE = 'koma-font-unavailable'
/** A host that carries fewer faces says which, as `KOMA_TEXT_FONT_ROLES`; the app carries all. */
function carriedRoles(doc: Document): TextFontRole[] {
  const all = Object.keys(TEXT_FONT_FAMILIES) as TextFontRole[]
  const named = (doc.defaultView as (Window & { KOMA_TEXT_FONT_ROLES?: unknown }) | null)
    ?.KOMA_TEXT_FONT_ROLES
  return Array.isArray(named) ? all.filter((role) => named.includes(role)) : all
}
const STYLE = 'data-koma-text-fonts'
const notified = new WeakSet<Document>()
const registries = new WeakMap<Document, Map<string, Promise<void>>>()
/** Fixed local URLs only; native Host supplies its own trusted resource root. */
export function installTextFonts(doc: Document): void {
  if (doc.head.querySelector(`[${STYLE}]`)) return
  const rules = textFontRules(doc)
  if (!rules.length) return
  const style = doc.createElement('style')
  style.setAttribute(STYLE, '')
  style.textContent = rules.map(({ text }) => text).join('\n')
  doc.head.append(style)
}
/** Keep generated src descriptors intact even in hosts with incomplete CSSOM serialization. */
export function textFontRules(doc: Document): { font: TextFontId; text: string; base: string }[] {
  const base = doc.querySelector<HTMLMetaElement>('meta[name="koma-text-font-root"]')?.content
  let root: string
  try {
    root = base
      ? `${base.replace(/\/$/, '')}/`
      : new URL(`${import.meta.env.BASE_URL || '..'}fonts/cjk/`, doc.baseURI).href
  } catch {
    return []
  }
  // One rule per face: a browser fetches only the faces its text uses (THM-015).
  return carriedRoles(doc).flatMap((role) =>
    TEXT_FONT_WEIGHTS[role].map((weight) => ({
      font: `${role}-${weight}` as TextFontId,
      base: root,
      text:
        '@font-face{font-family:"' +
        TEXT_FONT_FAMILIES[role] +
        '";font-style:normal;font-weight:' +
        [...new Set(textFontWeightRange(role, weight))].join(' ') +
        ';font-display:swap;src:url("' +
        new URL(`${role}-${weight}.woff2`, root).href.replaceAll('"', '%22') +
        '") format("woff2");}',
    })),
  )
}
/** Parsed font stacks: every text element of every drawn page asks again, mostly for a few. */
const parsedFamilies = new Map<string, readonly string[]>()
const PARSED_FAMILIES_KEPT = 256
/** Read CSS quoting/escapes with the same parser already used by theme/style validation. */
export function cssFontFamilies(value: string, keepCase = false): readonly string[] {
  const key = `${keepCase ? 'k' : 'l'}${value}`
  const known = parsedFamilies.get(key)
  if (known) return known
  const names = Object.freeze(parseFontFamilies(value, keepCase))
  if (parsedFamilies.size >= PARSED_FAMILIES_KEPT) parsedFamilies.clear()
  parsedFamilies.set(key, names)
  return names
}
function parseFontFamilies(value: string, keepCase: boolean): string[] {
  const named = (words: string[]) => (keepCase ? words.join(' ') : words.join(' ').toLowerCase())
  try {
    const parsed = parse(value, { context: 'value' })
    if (parsed.type !== 'Value') return []
    const names: string[] = []
    let words: string[] = []
    for (const node of parsed.children) {
      if (node.type === 'Operator' && node.value === ',') {
        if (words.length) names.push(named(words))
        words = []
        continue
      }
      if (node.type === 'String') {
        if (words.length) return []
        words.push(node.value)
        continue
      }
      if (node.type !== 'Identifier') return []
      words.push(ident.decode(node.name))
    }
    if (words.length) names.push(named(words))
    return names
  } catch {
    return []
  }
}
/** What is not text set in a text font: pictures, code that runs, styles and typeset math. */
const NOT_TEXT = 'svg, script, style, [data-math-tex]'
/**
 * The elements under `root`, in document order, that hold text of their own, leaving out
 * whatever is inside {@link NOT_TEXT}. A subtree left out is not entered at all.
 */
export function* textElements(root: HTMLElement): Generator<HTMLElement> {
  if (root.closest(NOT_TEXT)) return
  const ownText = (element: Element) => {
    for (let node = element.firstChild; node; node = node.nextSibling)
      if (node.nodeType === 3 && node.textContent?.trim()) return true
    return false
  }
  if (ownText(root)) yield root
  const walker = root.ownerDocument.createTreeWalker(root, 1, {
    acceptNode: (node) => ((node as Element).matches(NOT_TEXT) ? 2 : 1),
  })
  for (let node = walker.nextNode(); node; node = walker.nextNode())
    if (ownText(node as Element)) yield node as HTMLElement
}
/** Snapshot only actual text uses. An explicit custom family remains the author's choice. */
export function textFontsIn(root: HTMLElement): Set<TextFontId> {
  const ids = new Set<TextFontId>()
  const win = root.ownerDocument.defaultView
  if (!win) return ids
  for (const element of textElements(root)) {
    const style = win.getComputedStyle(element)
    const families = cssFontFamilies(style.fontFamily)
    // The face CSS matching chooses among the role's faces (THM-015). A face this host does not
    // carry is not required: the computer's copy, or a named fallback, draws it.
    const weight = numericFontWeight(style.fontWeight) ?? 400
    for (const role of carriedRoles(root.ownerDocument)) {
      if (families.includes(TEXT_FONT_FAMILIES[role].toLowerCase()))
        ids.add(`${role}-${drawnTextFontWeight(role, weight)}` as TextFontId)
    }
  }
  return ids
}
/** CSS generic families: the browser always has one, so they are never missing (THM-013). */
const GENERIC_FAMILIES = new Set([
  'serif',
  'sans-serif',
  'monospace',
  'cursive',
  'fantasy',
  'system-ui',
  'ui-serif',
  'ui-sans-serif',
  'ui-monospace',
  'ui-rounded',
  'emoji',
  'math',
  'fangsong',
  'inherit',
  'initial',
  'unset',
  '-apple-system',
  'blinkmacsystemfont',
])
/** Latin, digits and Japanese, so a font for either script measures differently from a fallback. */
const SAMPLE = 'mmmmmmmmmmlli WwQq 0123456789 日本語のテキスト'
const quoted = (family: string) => `"${family.replaceAll('\\', '\\\\').replaceAll('"', '\\"')}"`
/**
 * Whether the computer or the page has `family`. `document.fonts.check()` cannot tell: it says
 * yes for a name no face has at all. A face the page declares is asked directly; any other name
 * is drawn on a canvas against three generic fallbacks, and a family that changes none of their
 * widths is not there.
 */
async function hasFamily(doc: Document, family: string): Promise<boolean> {
  const faces = [...(doc.fonts ?? [])].filter(
    (face) => face.family.replace(/^["']|["']$/g, '').toLowerCase() === family.toLowerCase(),
  )
  if (faces.length) {
    // One letter tells whether the face loads; the whole sample would fetch every slice it
    // touches of a face cut into slices.
    await doc.fonts.load(`16px ${quoted(family)}`, 'A').catch(() => [])
    if (faces.some((face) => face.status === 'loaded')) return true
  }
  const context = doc.createElement('canvas').getContext('2d')
  // Without a canvas nothing can be told; say nothing rather than warn wrongly.
  if (!context) return true
  return ['monospace', 'serif', 'sans-serif'].some((fallback) => {
    context.font = `72px ${fallback}`
    const plain = context.measureText(SAMPLE).width
    context.font = `72px ${quoted(family)}, ${fallback}`
    return context.measureText(SAMPLE).width !== plain
  })
}
/** A font a deck asks for by name that is not here, and what draws its text instead (THM-013). */
export interface MissingFont {
  family: string
  instead?: string
}
/**
 * The fonts the text under `root` asks for first that this computer does not have (THM-013).
 * Only the first family of each text's stack is the author's choice; the ones after it are
 * fallbacks, and generic families never count. Call it once fonts have loaded.
 */
export async function missingFontsIn(root: HTMLElement): Promise<MissingFont[]> {
  return missingFonts(root.ownerDocument, fontStacksIn(root), new Map())
}
/** The font stack, as written, of each element under `root` that holds text, in document order. */
function fontStacksIn(root: HTMLElement): (readonly string[])[] {
  const win = root.ownerDocument.defaultView
  if (!win) return []
  return [...textElements(root)].map((element) =>
    cssFontFamilies(win.getComputedStyle(element).fontFamily, true),
  )
}
/**
 * The fonts that `stacks` ask for first that this computer does not have; `known` holds what is
 * known of each family, by its lowercase name, and is shared by the pages asked about together.
 */
async function missingFonts(
  doc: Document,
  stacks: readonly (readonly string[])[],
  known: Map<string, Promise<boolean>>,
): Promise<MissingFont[]> {
  const has = (family: string) => {
    const key = family.toLowerCase()
    let found = known.get(key)
    if (!found) {
      found = hasFamily(doc, family)
      known.set(key, found)
    }
    return found
  }
  const missing = new Map<string, MissingFont>()
  for (const families of stacks) {
    const first = families[0]
    if (!first || GENERIC_FAMILIES.has(first.toLowerCase())) continue
    if (missing.has(first.toLowerCase()) || (await has(first))) continue
    let instead: string | undefined
    for (const next of families.slice(1))
      if (GENERIC_FAMILIES.has(next.toLowerCase()) || (await has(next))) {
        instead = next
        break
      }
    missing.set(first.toLowerCase(), { family: first, ...(instead ? { instead } : {}) })
  }
  return [...missing.values()]
}
/** A weight text asks of a bundled family that has no face for it, and the one it is drawn in. */
export interface UnavailableWeight {
  family: string
  requested: number
  drawn: number
}
/**
 * The weights the text under `root` asks of a bundled family that has no face of that weight
 * (THM-015), each family and weight once, in document order. Only the first family of a stack
 * counts, as for a missing font.
 */
export function unavailableWeightsIn(root: HTMLElement): UnavailableWeight[] {
  const win = root.ownerDocument.defaultView
  if (!win) return []
  const found = new Map<string, UnavailableWeight>()
  const roles = Object.entries(TEXT_FONT_FAMILIES) as [TextFontRole, string][]
  for (const element of textElements(root)) {
    const style = win.getComputedStyle(element)
    const first = cssFontFamilies(style.fontFamily)[0]
    const role = roles.find(([, family]) => family.toLowerCase() === first)?.[0]
    const requested = numericFontWeight(style.fontWeight)
    if (!role || requested === undefined || TEXT_FONT_WEIGHTS[role].includes(requested)) continue
    if (fromBolder(element, requested)) continue
    const key = `${role}-${requested}`
    if (!found.has(key))
      found.set(key, {
        family: TEXT_FONT_FAMILIES[role],
        requested,
        drawn: drawnTextFontWeight(role, requested),
      })
  }
  return [...found.values()]
}
/**
 * Whether `element` is strong or bold text whose weight is the browser's own `bolder` of its
 * parent's, as a bold word in a bold title is 900: nobody wrote that weight (THM-015).
 */
function fromBolder(element: HTMLElement, weight: number): boolean {
  if (!element.matches('strong, b')) return false
  const parent = element.parentElement
  const win = element.ownerDocument.defaultView
  const outer = parent && win ? numericFontWeight(win.getComputedStyle(parent).fontWeight) : 400
  if (outer === undefined) return false
  const bolder = outer < 350 ? 400 : outer < 550 ? 700 : Math.max(900, outer)
  return weight === bolder
}
/** How a weight a font has no face for is said in a report (THM-015). */
export const unavailableWeightDetail = ({ family, requested, drawn }: UnavailableWeight) =>
  `"${family}" has no ${requested}; drawn at ${drawn}`
/** How a missing font is said in a report: its name, and what is used instead when known. */
export const missingFontDetail = ({ family, instead }: MissingFont) =>
  `"${family}" is not installed on this computer; ${instead ? `"${instead}"` : 'a fallback font'} is used instead`
/** Remembered loads; a build that slices the faces asks again for text with other characters. */
const KEPT_LOADS = 512
/**
 * The characters a face must load for `text`, once each, in order: where the faces are cut into
 * `unicode-range` slices, a load fetches only the slices these fall in. `A` keeps one slice in
 * every load, so a text no slice covers still finds the face.
 */
const sampleOf = (text: string) => [...new Set(`A${text.replace(/\s+/g, '')}`)].sort().join('')
/** What a face loads when no text is named: Latin and Japanese, as an output embeds it whole. */
const WHOLE_FACE_SAMPLE = '日本語Ag'
/**
 * Fonts.ready alone resolves even when a face fails. Require the requested local face: for
 * `text`, only the characters it uses; without, the fixed sample outputs ask with.
 */
export async function requireTextFontIds(
  doc: Document,
  ids: ReadonlySet<TextFontId>,
  signal?: AbortSignal,
  text?: string,
): Promise<void> {
  if (signal?.aborted) throw new Error('Text font output snapshot was cancelled')
  if (!ids.size) return
  installTextFonts(doc)
  let registry = registries.get(doc)
  if (!registry) {
    registry = new Map()
    registries.set(doc, registry)
  }
  const sample = text === undefined ? WHOLE_FACE_SAMPLE : sampleOf(text)
  if (registry.size > KEPT_LOADS) registry.clear()
  const ready = Promise.all(
    [...ids].map((id) => {
      const key = `${id}\0${sample}`
      let loaded = registry.get(key)
      if (!loaded) {
        // A failure is not kept: the next view or output asks again.
        loaded = loadFace(doc, id, sample).catch((error: unknown) => {
          registry.delete(key)
          throw error
        })
        registry.set(key, loaded)
      }
      return loaded
    }),
  )
  if (!signal) {
    await ready
    return
  }
  let cancel = () => {}
  const aborted = new Promise<never>((_resolve, reject) => {
    cancel = () => reject(new Error('Text font output snapshot was cancelled'))
    signal.addEventListener('abort', cancel, { once: true })
    if (signal.aborted) cancel()
  })
  try {
    await Promise.race([ready, aborted])
  } finally {
    signal.removeEventListener('abort', cancel)
  }
}
export function requireTextFonts(root: HTMLElement): Promise<void> {
  installTextFonts(root.ownerDocument)
  return requireTextFontIds(
    root.ownerDocument,
    textFontsIn(root),
    undefined,
    root.textContent ?? '',
  )
}
const toldFonts = new WeakMap<Document, Set<string>>()
/** Pages waiting to be checked for missing fonts, by document. */
const unchecked = new Map<Document, { root: HTMLElement; current: () => boolean }[]>()
/**
 * Each missing family is said once per document, as an event the app turns into a notice. The
 * pages asked about in one task are checked together, once the fonts are in: their styles are
 * read one after another, so the document is laid out for them once rather than once a page, and
 * after the frame that shows them, which has laid them out already.
 */
function tellMissingFonts(root: HTMLElement, current: () => boolean) {
  const doc = root.ownerDocument
  const waiting = unchecked.get(doc)
  if (waiting) {
    waiting.push({ root, current })
    return
  }
  const pages = [{ root, current }]
  unchecked.set(doc, pages)
  afterPaint(doc, () => {
    unchecked.delete(doc)
    void tellMissingFontsOf(doc, pages)
  })
}
async function tellMissingFontsOf(
  doc: Document,
  pages: readonly { root: HTMLElement; current: () => boolean }[],
) {
  try {
    // A host without a font set (or any failure here) only means nothing is said.
    await doc.fonts?.ready
  } catch {
    return
  }
  const known = new Map<string, Promise<boolean>>()
  const stacks = pages.map(({ root }) => {
    try {
      return fontStacksIn(root)
    } catch {
      return undefined
    }
  })
  for (const [i, { root, current }] of pages.entries()) {
    const written = stacks[i]
    if (!written) continue
    let missing: MissingFont[]
    try {
      missing = await missingFonts(doc, written, known)
    } catch {
      continue
    }
    if (!current() || !root.isConnected) continue
    let told = toldFonts.get(doc)
    if (!told) {
      told = new Set()
      toldFonts.set(doc, told)
    }
    const EventType = doc.defaultView?.CustomEvent
    for (const font of missing) {
      const key = font.family.toLowerCase()
      if (told.has(key) || !EventType) continue
      told.add(key)
      root.dispatchEvent(new EventType(FONT_UNAVAILABLE, { bubbles: true, detail: font }))
    }
  }
}
/** Screen swaps without blocking input; late completion never changes an old view's state. */
export async function prepareTextFonts(
  root: HTMLElement,
  current: () => boolean,
): Promise<boolean> {
  installTextFonts(root.ownerDocument)
  root.dataset.textFontState = 'loading'
  try {
    await drawnTogether(root.ownerDocument)
    if (!current() || !root.isConnected) return false
    await requireTextFonts(root)
    if (!current() || !root.isConnected) return false
    root.dataset.textFontState = 'ready'
    delete root.dataset.textFontFailure
    notified.delete(root.ownerDocument)
    const EventType = root.ownerDocument.defaultView?.CustomEvent
    if (EventType) root.dispatchEvent(new EventType(TEXT_FONT_READY, { bubbles: true }))
    void tellMissingFonts(root, current)
    return true
  } catch (error) {
    if (!current() || !root.isConnected) return false
    root.dataset.textFontState = 'fallback'
    if (error instanceof TextFontError)
      root.dataset.textFontFailure = `${error.font}: ${error.reason}`
    if (error instanceof TextFontError && !notified.has(root.ownerDocument)) {
      notified.add(root.ownerDocument)
      const EventType = root.ownerDocument.defaultView?.CustomEvent
      if (EventType)
        root.dispatchEvent(new EventType(TEXT_FONT_FAILURE, { bubbles: true, detail: error.font }))
    }
    return false
  }
}
