import '@language/render/slide-layer.css'
import './preview.css'
import { shownDeck } from '@language/core/model/deck'
import { documentType } from '@language/core/model/page'
import { deckOf, type ExportInput } from '@language/export/page/prepare-deck'
import { cancelStaticAnimations, freezeAnimations } from '@language/export/static-animation'
import { fitSlots } from '@language/render/fit'
import { cancelMath, requireMath } from '@language/render/math/math-dom'
import { applyAnimationSheet } from '@language/render/motion/animation-isolation'
import { renderSlide } from '@language/render/slide'
import { requireCssImages } from '@language/render/styles/css-images'
import { prepareTextFonts } from '@language/render/text/text-fonts'

declare function acquireVsCodeApi(): { postMessage(message: unknown): void }

interface Snapshot {
  kind: 'snapshot'
  revision: number
  text: string
  images: [string, string][]
  theme?: ExportInput['theme']
  problem?: string
}

function required<T extends HTMLElement>(id: string): T {
  const element = document.getElementById(id)
  if (!element) throw Error(`Preview host is missing ${id}`)
  return element as T
}
const api = acquireVsCodeApi()
const root = required('preview')
const status = required('preview-status')
const previous = required<HTMLButtonElement>('previous')
const next = required<HTMLButtonElement>('next')
const position = required('position')
let revision = -1
let page = 0
let count = 0
let size = { width: 1920, height: 1080 }
let active = true

function scale() {
  const ratio = Math.max(0.01, root.clientWidth / size.width)
  root.style.height = `${size.height * ratio}px`
  root.style.setProperty('--preview-scale', String(ratio))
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
      base: '',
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

previous.onclick = () => show(page - 1)
next.onclick = () => show(page + 1)
addEventListener('message', (event: MessageEvent<Snapshot>) => {
  const value = event.data
  if (
    !active ||
    value?.kind !== 'snapshot' ||
    !Number.isSafeInteger(value.revision) ||
    value.revision <= revision
  )
    return
  revision = value.revision
  void draw(value).catch(() => {
    if (active && value.revision === revision)
      status.textContent = 'The slide preview could not be drawn.'
  })
})
const resize = new ResizeObserver(scale)
resize.observe(root)
addEventListener('pagehide', () => {
  active = false
  resize.disconnect()
  cancelMath(root)
})
show(0)
api.postMessage({ kind: 'ready' })
