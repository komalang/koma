import '@language/render/slide-layer.css'
import './preview.css'
import { shownDeck } from '@language/core/model/deck'
import { documentType } from '@language/core/model/page'
import { deckOf } from '@language/export/page/prepare-deck'
import { cancelStaticAnimations, freezeAnimations } from '@language/export/static-animation'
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

function show(index: number) {
  page = Math.max(0, Math.min(index, count - 1))
  for (const [i, slide] of [...root.querySelectorAll<HTMLElement>(':scope > .slide')].entries())
    slide.hidden = i !== page
  position.textContent = count ? `${page + 1} / ${count}` : '0 / 0'
  previous.disabled = page === 0
  next.disabled = page + 1 >= count
  scale()
}

async function draw(message: Snapshot) {
  const still = () => active && revision === message.revision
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
  if (!still()) return
  const deck = shownDeck(prepared.deck)
  const images = Object.assign(new Map(message.images), { localOnly: true })
  const staging = document.createElement('div')
  staging.className = 'preview-staging'
  staging.style.setProperty('--page-width', `${deck.page.width}px`)
  staging.style.setProperty('--page-height', `${deck.page.height}px`)
  staging.innerHTML = deck.slides
    .map((slide) =>
      renderSlide(slide, {
        images,
        kind: documentType(deck.page),
        mathRenderer: prepared.mathRenderer,
        animationContext: prepared.animationContext?.sheets.get(slide.content),
      }),
    )
    .join('')
  for (const [index, section] of [...staging.children].entries()) {
    const slide = deck.slides[index]
    const sheet = slide && prepared.animationContext?.sheets.get(slide.content)
    if (sheet && section instanceof HTMLElement) applyAnimationSheet(section, sheet)
  }
  freezeAnimations(staging)
  cancelStaticAnimations(staging)
  for (const anchor of staging.querySelectorAll('a[href]')) anchor.removeAttribute('href')
  document.body.append(staging)
  try {
    await Promise.all([
      requireMath(staging, { renderer: prepared.mathRenderer, current: still }),
      requireCssImages(staging),
      prepareTextFonts(staging, still),
      ...[...staging.querySelectorAll('img')].map((image) => image.decode().catch(() => {})),
    ])
    if (!still()) return
    fitSlots(staging)
    size = deck.page
    count = deck.slides.length
    drawn = { prepared, deck, images, name: message.name || 'preview.koma' }
    cancelMath(root)
    root.replaceChildren(...staging.children)
    root.style.setProperty('--page-width', `${size.width}px`)
    root.style.setProperty('--page-height', `${size.height}px`)
    root.dataset.revision = String(revision)
    status.textContent = message.problem ?? ''
    show(page)
  } finally {
    staging.remove()
  }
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
    page = value.page
    if (count) show(page)
    return
  }
  if (value.kind === 'draw-export') {
    const { id, drawing } = value
    void inTurn(async () => {
      if (!drawn) throw Error('The preview has not drawn the deck yet.')
      return drawExport(drawing, drawn)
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
  void inTurn(() => draw(value)).catch((error: unknown) => {
    if (active && value.revision === revision)
      status.textContent = `The slide preview could not be drawn${
        error instanceof Error && error.message ? `: ${error.message}` : '.'
      }`
  })
})
const resize = new ResizeObserver(scale)
resize.observe(viewport)
addEventListener('pagehide', () => {
  active = false
  resize.disconnect()
  cancelMath(root)
})
show(0)
api.postMessage({ kind: 'ready' })
