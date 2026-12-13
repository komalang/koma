import '@language/render/slide-layer.css'
import './preview.css'
import { type Document, shownDeck } from '@language/core/model/deck'
import { documentType } from '@language/core/model/page'
import { deckOf } from '@language/export/page/prepare-deck'
import {
  cancelStaticAnimations,
  freezeAnimations,
  stillPseudoElements,
} from '@language/export/static-animation'
import { fitSlots } from '@language/render/fit'
import { cancelMath, requireMath } from '@language/render/math/math-dom'
import { applyAnimationSheet } from '@language/render/motion/animation-isolation'
import { renderSlide } from '@language/render/slide'
import { requireCssImages } from '@language/render/styles/css-images'
import { prepareTextFonts } from '@language/render/text/text-fonts'
import {
  type KeyCommand,
  keyCommand,
  parseJump,
  type Zoom,
  zoomLabel,
  zoomStep,
} from './preview-controls'
import { type DrawnDeck, drawExport } from './preview-export'
import {
  EXPORT_FORMATS,
  type ExportFormat,
  hostMessage,
  type Snapshot,
  type WebviewMessage,
} from './preview-protocol'

declare function acquireVsCodeApi(): { postMessage(message: WebviewMessage): void }

function required<T extends HTMLElement>(id: string): T {
  const element = document.getElementById(id)
  if (!element) throw Error(`Preview host is missing ${id}`)
  return element as T
}
const api = acquireVsCodeApi()
const viewport = required('viewport')
const root = required('preview')
const status = required('preview-status')
const previous = required<HTMLButtonElement>('previous')
const next = required<HTMLButtonElement>('next')
const position = required<HTMLButtonElement>('position')
const jump = required<HTMLInputElement>('jump')
const zoomOut = required<HTMLButtonElement>('zoom-out')
const zoomIn = required<HTMLButtonElement>('zoom-in')
const zoomReset = required<HTMLButtonElement>('zoom')
const exportButton = required<HTMLButtonElement>('export')
const exportMenu = required('export-menu')
const mac = /Mac|iPhone|iPad/.test(navigator.platform)
/**
 * `deckOf` admits the pictures document CSS names against its base. The preview draws them only
 * from the host's bounded image map (`localOnly`), so this base never resolves and is never asked.
 */
const ADMISSION_BASE = 'https://preview.koma.invalid/'
let revision = -1
let page = 0
let count = 0
let size = { width: 1920, height: 1080 }
let zoom: Zoom = 'fit'
let active = true
let drawn: DrawnDeck | undefined
/** What the host said it could not read for the current revision. */
let problem = ''
/** Drawing and exporting take turns: each installs the deck's theme in the document. */
let turn: Promise<unknown> = Promise.resolve()
const inTurn = <T>(work: () => Promise<T>): Promise<T> => {
  const result = turn.then(work)
  turn = result.catch(() => {})
  return result
}

function scale() {
  // The viewport's 12px padding on each side stays clear around the slide.
  const room = {
    width: Math.max(1, viewport.clientWidth - 24),
    height: Math.max(1, viewport.clientHeight - 24),
  }
  const fit = Math.max(0.01, Math.min(room.width / size.width, room.height / size.height))
  const ratio = fit * (zoom === 'fit' ? 1 : zoom)
  root.style.width = `${size.width * ratio}px`
  root.style.height = `${size.height * ratio}px`
  root.style.setProperty('--preview-scale', String(ratio))
  viewport.dataset.zoom = zoom === 'fit' ? 'fit' : 'manual'
  zoomReset.textContent = zoomLabel(zoom)
  zoomReset.title = zoom === 'fit' ? 'Fit to panel' : 'Reset to fit'
  zoomOut.disabled = zoom !== 'fit' && zoom <= 0.5
  zoomIn.disabled = zoom !== 'fit' && zoom >= 2
}

function setZoom(value: Zoom) {
  zoom = value
  scale()
}

/** A deck as one snapshot prepared it: slides are drawn from it one at a time, on demand. */
interface Prepared {
  revision: number
  prepared: Awaited<ReturnType<typeof deckOf>>
  deck: Document
}
/** A drawn slide, and the pictures it was drawn without because they had not arrived yet. */
interface Drawn {
  section: HTMLElement
  waiting: ReadonlySet<string>
}

/** The pictures the host sent, by path, and those it says follow for this revision. */
const pictures = new Map<string, string>()
let pending = new Set<string>()
let picturesIn: (() => void)[] = []
/** Counts pictures arriving, so a slide drawn without one is drawn again. */
let arrivals = 0
let current: Prepared | undefined
/** The current revision's drawn slides, so going back to one is instant. */
const slides = new Map<number, Drawn>()
/** Counts navigations and exports; a prefetch stops when it changes. */
let nav = 0
/** The slide being drawn now, cancelled when it is no longer wanted. */
let inflight: { staging: HTMLElement; index: number } | undefined
let prefetchHandle: number | undefined
// The still pseudo-elements of every drawn slide, installed once for the preview.
document.head.append(stillPseudoElements(root))

/** Apply the pictures a snapshot or the message after it carries. */
function receive(images: [string, string][], keys: readonly string[] | undefined) {
  let replaced = false
  if (keys) {
    const kept = new Set(keys)
    for (const name of pictures.keys())
      if (!kept.has(name)) {
        pictures.delete(name)
        replaced = true
      }
  } else {
    replaced = pictures.size > 0
    pictures.clear()
  }
  for (const [name, url] of images) {
    if (pictures.has(name) && pictures.get(name) !== url) replaced = true
    pictures.set(name, url)
  }
  return replaced
}
function settlePictures(names: Iterable<string>) {
  pending = new Set(names)
  if (pending.size) return
  for (const done of picturesIn) done()
  picturesIn = []
}
/** Done once every picture of the deck has arrived. */
const allPictures = () =>
  pending.size ? new Promise<void>((done) => picturesIn.push(done)) : Promise.resolve()

const live = (state: Prepared) => active && state === current && state.revision === revision

function updateToolbar() {
  position.textContent = count ? `${page + 1} / ${count}` : '0 / 0'
  previous.disabled = page === 0
  next.disabled = page + 1 >= count
}

function cancelInflight(unless?: number) {
  if (inflight && inflight.index !== unless) cancelMath(inflight.staging)
}

function cancelPrefetch() {
  if (prefetchHandle !== undefined) cancelIdleCallback(prefetchHandle)
  prefetchHandle = undefined
}

/** Draw slide `index` of `state` alone, while `wanted` holds; nothing when it stops holding. */
async function drawSlide(
  state: Prepared,
  index: number,
  wanted: () => boolean,
): Promise<Drawn | undefined> {
  const slide = state.deck.slides[index]
  if (!slide) return undefined
  const { prepared, deck } = state
  const waiting = new Set<string>()
  // Pictures still to come are drawn as missing for now; which ones a slide asked for is kept.
  class Arriving extends Map<string, undefined> {
    override has(name: string) {
      const coming = super.has(name)
      if (coming) waiting.add(name)
      return coming
    }
  }
  const images = Object.assign(new Map(pictures), {
    localOnly: true,
    arriving: new Arriving([...pending].map((name) => [name, undefined])),
  })
  const staging = document.createElement('div')
  staging.className = 'preview-staging'
  staging.style.setProperty('--page-width', `${deck.page.width}px`)
  staging.style.setProperty('--page-height', `${deck.page.height}px`)
  staging.innerHTML = renderSlide(slide, {
    images,
    kind: documentType(deck.page),
    mathRenderer: prepared.mathRenderer,
    animationContext: prepared.animationContext?.sheets.get(slide.content),
  })
  const section = staging.firstElementChild
  if (!(section instanceof HTMLElement)) return undefined
  const sheet = prepared.animationContext?.sheets.get(slide.content)
  if (sheet) applyAnimationSheet(section, sheet)
  freezeAnimations(staging)
  for (const anchor of staging.querySelectorAll('a[href]')) anchor.removeAttribute('href')
  document.body.append(staging)
  cancelStaticAnimations(staging)
  const mine = { staging, index }
  inflight = mine
  const still = () => wanted() && live(state)
  try {
    await Promise.all([
      requireMath(staging, { renderer: prepared.mathRenderer, current: still }),
      requireCssImages(staging),
      prepareTextFonts(staging, still),
      ...[...staging.querySelectorAll('img')].map((image) => image.decode().catch(() => {})),
    ])
    if (!still()) return undefined
    fitSlots(staging)
    section.hidden = false
    return { section, waiting }
  } catch (error) {
    // A drawing cancelled because it is no longer wanted is not a failure.
    if (!still()) return undefined
    throw error
  } finally {
    if (inflight === mine) inflight = undefined
    staging.remove()
  }
}

function mount(state: Prepared, drawn: Drawn) {
  size = state.deck.page
  root.style.setProperty('--page-width', `${size.width}px`)
  root.style.setProperty('--page-height', `${size.height}px`)
  root.replaceChildren(drawn.section)
  root.dataset.revision = String(state.revision)
  root.dataset.page = String(page)
  cancelStaticAnimations(root)
  scale()
}

/** Show the slide the toolbar points at: drawn already, or drawn now in its turn. */
async function present(state: Prepared) {
  while (live(state)) {
    const index = page
    let drawn = slides.get(index)
    if (!drawn) {
      const seen = arrivals
      drawn = await drawSlide(state, index, () => index === page)
      if (!drawn) {
        if (index === page && live(state)) return
        continue
      }
      // A picture it waited for arrived while it was drawn: draw it again.
      if (drawn.waiting.size && seen !== arrivals) continue
      slides.set(index, drawn)
    }
    if (index !== page) continue
    mount(state, drawn)
    prefetch(state)
    return
  }
}

/** Draw the next slide, then the previous one, while the preview is idle. */
function prefetch(state: Prepared) {
  cancelPrefetch()
  const ticket = nav
  const step = () => {
    prefetchHandle = undefined
    if (!live(state) || ticket !== nav) return
    const index = [page + 1, page - 1].find((i) => i >= 0 && i < count && !slides.has(i))
    if (index === undefined) return
    void inTurn(async () => {
      if (!live(state) || ticket !== nav || slides.has(index)) return
      const seen = arrivals
      const drawn = await drawSlide(state, index, () => ticket === nav || index === page)
      if (drawn && !(drawn.waiting.size && seen !== arrivals) && live(state))
        slides.set(index, drawn)
      if (ticket === nav) prefetchHandle = requestIdleCallback(step, { timeout: 2000 })
    }).catch(() => {})
  }
  prefetchHandle = requestIdleCallback(step, { timeout: 2000 })
}

function show(index: number) {
  const target = Math.max(0, Math.min(index, count - 1))
  if (target !== page) {
    page = target
    nav++
    cancelPrefetch()
    cancelInflight(page)
    api.postMessage({ kind: 'page', page })
  }
  updateToolbar()
  const state = current
  // A snapshot still being prepared shows this page when it is ready.
  if (!state || !live(state)) return scale()
  const drawn = slides.get(page)
  if (drawn) {
    if (root.dataset.page !== String(page) || root.dataset.revision !== String(state.revision))
      mount(state, drawn)
    else scale()
    prefetch(state)
    return
  }
  void inTurn(() => present(state)).catch(failed(state.revision))
}

const failed = (at: number) => (error: unknown) => {
  if (active && at === revision)
    status.textContent = `The slide preview could not be drawn${
      error instanceof Error && error.message ? `: ${error.message}` : '.'
    }`
}

async function draw(message: Snapshot) {
  const prepared = await deckOf(
    {
      text: message.text,
      name: 'preview.koma',
      base: ADMISSION_BASE,
      ...(message.cssFiles ? { cssFiles: message.cssFiles } : {}),
      ...(message.theme ? { theme: message.theme } : {}),
    },
    false,
  )
  if (!active || revision !== message.revision) return
  const deck = shownDeck(prepared.deck)
  const state: Prepared = { revision: message.revision, prepared, deck }
  current = state
  slides.clear()
  cancelPrefetch()
  count = deck.slides.length
  page = Math.max(0, Math.min(page, count - 1))
  drawn = { prepared, deck, images: pictures, name: message.name || 'preview.koma' }
  updateToolbar()
  if (!count) {
    root.replaceChildren()
    root.dataset.revision = String(state.revision)
    delete root.dataset.page
    scale()
  } else await present(state)
  if (live(state)) status.textContent = problem
}

// Page number: a button that becomes a compact field to jump to a slide.
function openJump() {
  if (!count) return
  jump.value = String(page + 1)
  jump.max = String(count)
  jump.style.width = `${Math.max(2, String(count).length) + 1.5}ch`
  position.hidden = true
  jump.hidden = false
  jump.focus()
  jump.select()
}
function closeJump(go: boolean) {
  if (jump.hidden) return
  const target = go ? parseJump(jump.value, count) : undefined
  jump.hidden = true
  position.hidden = false
  if (target !== undefined) show(target)
  position.focus()
}
position.onclick = openJump
jump.addEventListener('keydown', (event) => {
  event.stopPropagation()
  if (event.key === 'Enter') {
    event.preventDefault()
    closeJump(true)
  } else if (event.key === 'Escape') {
    event.preventDefault()
    closeJump(false)
  }
})
jump.addEventListener('blur', () => closeJump(false))

// Export menu.
const menuItems = () => [...exportMenu.querySelectorAll<HTMLButtonElement>('[role="menuitem"]')]
function openMenu(focus: 'first' | 'last' | undefined) {
  exportMenu.hidden = false
  exportButton.setAttribute('aria-expanded', 'true')
  const items = menuItems()
  if (focus) (focus === 'first' ? items[0] : items.at(-1))?.focus()
}
function closeMenu(refocus: boolean) {
  if (exportMenu.hidden) return
  exportMenu.hidden = true
  exportButton.setAttribute('aria-expanded', 'false')
  if (refocus) exportButton.focus()
}
exportButton.onclick = () => (exportMenu.hidden ? openMenu('first') : closeMenu(false))
exportButton.addEventListener('keydown', (event) => {
  if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
    event.preventDefault()
    event.stopPropagation()
    openMenu(event.key === 'ArrowDown' ? 'first' : 'last')
  }
})
exportMenu.addEventListener('keydown', (event) => {
  event.stopPropagation()
  const items = menuItems()
  const at = items.indexOf(document.activeElement as HTMLButtonElement)
  if (event.key === 'Escape') {
    event.preventDefault()
    closeMenu(true)
  } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
    event.preventDefault()
    const step = event.key === 'ArrowDown' ? 1 : -1
    items[(at + step + items.length) % items.length]?.focus()
  } else if (event.key === 'Home' || event.key === 'End') {
    event.preventDefault()
    ;(event.key === 'Home' ? items[0] : items.at(-1))?.focus()
  } else if (event.key === 'Tab') closeMenu(false)
})
for (const item of menuItems())
  item.onclick = () => {
    const format = item.dataset.format as ExportFormat
    closeMenu(true)
    if ((EXPORT_FORMATS as readonly string[]).includes(format))
      api.postMessage({ kind: 'export', format })
  }
document.addEventListener('pointerdown', (event) => {
  const target = event.target as Node
  if (!exportMenu.contains(target) && !exportButton.contains(target)) closeMenu(false)
})

function run(command: KeyCommand) {
  if (command === 'previous') show(page - 1)
  else if (command === 'next') show(page + 1)
  else if (command === 'first') show(0)
  else if (command === 'last') show(count - 1)
  else if (command === 'zoom-reset') setZoom('fit')
  else setZoom(zoomStep(zoom, command === 'zoom-in' ? 1 : -1))
}

previous.onclick = () => run('previous')
next.onclick = () => run('next')
zoomOut.onclick = () => run('zoom-out')
zoomIn.onclick = () => run('zoom-in')
zoomReset.onclick = () => run('zoom-reset')
// Captured on the window, so VS Code does not also zoom its own window for Cmd/Ctrl + =/-/0.
addEventListener(
  'keydown',
  (event) => {
    if (event.target === jump || !exportMenu.hidden) return
    const command = keyCommand(event, mac)
    if (!command) return
    // Arrow keys on a focused toolbar button still move between slides; Space/Enter press it.
    event.preventDefault()
    event.stopPropagation()
    run(command)
  },
  true,
)

addEventListener('message', (event: MessageEvent<unknown>) => {
  const value = hostMessage(event.data)
  if (!active || !value) return
  if (value.kind === 'reveal') {
    if (count) show(value.page)
    else page = value.page
    return
  }
  if (value.kind === 'images') {
    if (value.revision !== revision) return
    const replaced = receive(value.images, value.imageKeys)
    arrivals++
    settlePictures([])
    problem = value.problem ?? ''
    if (current?.revision === revision) status.textContent = problem
    // Slides drawn before their pictures came are drawn again, the shown one at once.
    for (const [index, slide] of slides) if (replaced || slide.waiting.size) slides.delete(index)
    const state = current
    if (state && live(state) && !slides.has(page))
      void inTurn(() => present(state)).catch(failed(state.revision))
    return
  }
  if (value.kind === 'draw-export') {
    const { id, drawing } = value
    // An export takes the next turn: a prefetch stops for it.
    nav++
    cancelPrefetch()
    cancelInflight(page)
    void inTurn(async () => {
      // The export draws every slide with every picture of the deck.
      await allPictures()
      if (!drawn) throw Error('The preview has not drawn the deck yet.')
      const images = Object.assign(new Map(pictures), { localOnly: true })
      return drawExport(drawing, { ...drawn, images })
    }).then(
      (result) => api.postMessage({ kind: 'exported', id, ...result }),
      (error: unknown) =>
        api.postMessage({
          kind: 'export-failed',
          id,
          message: error instanceof Error ? error.message : String(error),
        }),
    )
    return
  }
  if (value.revision <= revision) return
  revision = value.revision
  cancelPrefetch()
  cancelInflight()
  // Pictures are taken in as they come, in order with the messages that follow.
  receive(value.images, value.imageKeys)
  settlePictures(value.imageKeys ? (value.pendingImages ?? []) : [])
  problem = value.problem ?? ''
  void inTurn(() => draw(value)).catch(failed(value.revision))
})
const resize = new ResizeObserver(scale)
resize.observe(viewport)
addEventListener('pagehide', () => {
  active = false
  resize.disconnect()
  cancelPrefetch()
  cancelInflight()
})
updateToolbar()
scale()
api.postMessage({ kind: 'ready' })
