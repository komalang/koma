/**
 * The page an embed draws its sample in (EMB-001): the deck made ready by the same preparation the
 * command line exports through, and its pages drawn as `koma export` prints them (EXP-001), in a
 * frame of their own so neither the deck's theme nor the page around it reaches the other.
 * Only the slides' styles load here.
 */
import '../render/slide-layer.css'
import { shownDeck } from '../core/model/deck'
import { documentType } from '../core/model/page'
import { deckOf } from '../export/page/prepare-deck'
import { freezeAnimations } from '../export/static-animation'
import { fitSlots } from '../render/fit'
import { cancelMath, requireMath } from '../render/math/math-dom'
import { applyAnimationSheet } from '../render/motion/animation-isolation'
import {
  createPageTurn,
  motionDuration,
  pageMotionAt,
  pageTurnCss,
} from '../render/motion/page-motion'
import { renderSlide } from '../render/slide'
import { requireCssImages } from '../render/styles/css-images'
import { ownSvgIds } from '../render/svg-ids'
import { TEXT_FONT_FAMILIES, textFontsIn } from '../render/text/text-fonts'
import { type FromFrame, isMessage, parentOriginOf, type ToFrame, targetOf } from './protocol'

let host = document.getElementById('pages') as HTMLElement

/**
 * The text faces, sliced by `unicode-range` (scripts/embed-fonts.mjs): installed before anything
 * is drawn, under the mark that tells the shared font loader they are already there, so it does
 * not install whole fonts.
 */
const faces = new Promise<void>((ready) => {
  const link = document.createElement('link')
  link.rel = 'stylesheet'
  link.href = new URL('fonts/cjk/slices.css', location.href).href
  link.setAttribute('data-koma-text-fonts', '')
  link.addEventListener('load', () => ready())
  link.addEventListener('error', () => ready())
  document.head.append(link)
})

/** Load the slices the drawn text uses, in each face it is set in, and nothing else. */
async function loadSlices(pages: HTMLElement) {
  await faces
  const text = pages.textContent || 'A'
  await Promise.all(
    [...textFontsIn(pages)].map((id) => {
      const [role, weight] = id.split('-') as [keyof typeof TEXT_FONT_FAMILIES, string]
      return document.fonts.load(`${weight} 16px "${TEXT_FONT_FAMILIES[role]}"`, text)
    }),
  )
  await document.fonts.ready
}
let current = 0
let size = { width: 1440, height: 810 }
let latest = 0

/** The page that embeds this frame, which may be on another origin (EMB-003). */
const parentOrigin = parentOriginOf(location.hash, location.origin)
const reply = (message: FromFrame) => parent.postMessage(message, targetOf(parentOrigin))
const visible = () => host.querySelector<HTMLElement>(':scope > .slide:not([hidden])') ?? undefined
const navigation = createPageTurn(document, visible, motionDuration)
const turnStyle = document.createElement('style')
turnStyle.textContent = pageTurnCss
document.head.append(turnStyle)

/** Show one page, scaled to the frame's width. */
function show(page: number) {
  const slides = [...host.querySelectorAll<HTMLElement>(':scope > .slide')]
  current = Math.max(0, Math.min(page, slides.length - 1))
  for (const [index, slide] of slides.entries()) slide.hidden = index !== current
  host.style.setProperty('--embed-scale', String(innerWidth / size.width))
}

function turnTo(page: number, instant: boolean) {
  navigation.finish()
  const slides = [...host.querySelectorAll<HTMLElement>(':scope > .slide')]
  const to = Math.max(0, Math.min(page, slides.length - 1))
  if (to === current) return
  const effect = instant
    ? undefined
    : pageMotionAt(current, to, (index) => slides[index]?.dataset.komaTransition)
  navigation.turn(effect, to > current ? 'forward' : 'backward', () => show(to))
}

async function draw(id: number, text: string, base: string, page: number) {
  navigation.finish()
  latest = id
  const prepared = await deckOf({ text, name: 'sample.koma', base })
  if (id !== latest) return
  const deck = shownDeck(prepared.deck)
  size = { width: deck.page.width, height: deck.page.height }
  const next = document.createElement('div')
  next.className = host.className
  next.style.setProperty('--page-width', `${size.width}px`)
  next.style.setProperty('--page-height', `${size.height}px`)
  next.innerHTML = deck.slides
    .map((slide) =>
      renderSlide(slide, {
        base,
        images: prepared.pdf.images,
        mathRenderer: prepared.mathRenderer,
        kind: documentType(deck.page),
        animationContext: prepared.animationContext?.sheets.get(slide.content),
      }),
    )
    .join('')
  const sections = [...next.querySelectorAll<HTMLElement>(':scope > .slide')]
  for (const [index, section] of sections.entries()) {
    const slide = deck.slides[index]
    const sheet = slide && prepared.animationContext?.sheets.get(slide.content)
    if (sheet) applyAnimationSheet(section, sheet)
  }
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) freezeAnimations(next)
  // Lay the new pages out beside the shown ones, so fonts and sizes are measured before they show.
  next.style.visibility = 'hidden'
  next.style.position = 'absolute'
  document.body.append(next)
  await Promise.all([
    ...[...next.querySelectorAll('img')].map((image) => image.decode().catch(() => {})),
    requireCssImages(next),
    loadSlices(next),
    requireMath(next, { renderer: prepared.mathRenderer, current: () => id === latest }),
  ])
  if (id !== latest) return next.remove()
  ownSvgIds(next, 'embed')
  fitSlots(next)
  next.style.removeProperty('visibility')
  next.style.removeProperty('position')
  cancelMath(host)
  host.replaceWith(next)
  next.id = 'pages'
  host = next
  show(page)
  reply({ type: 'koma-drawn', id, pages: deck.slides.length, ...size })
}

addEventListener('message', (event: MessageEvent) => {
  if (event.origin !== parentOrigin || event.source !== parent || !isMessage(event.data)) return
  const message = event.data as ToFrame
  if (message.type === 'koma-page') return turnTo(message.page, message.instant === true)
  if (message.type === 'koma-draw')
    draw(message.id, message.text, message.base, message.page).catch((error: unknown) => {
      if (message.id !== latest) return
      reply({
        type: 'koma-failed',
        id: message.id,
        detail: error instanceof Error ? error.message : String(error),
      })
    })
})
addEventListener('resize', () => {
  navigation.finish()
  show(current)
})
reply({ type: 'koma-ready' })
