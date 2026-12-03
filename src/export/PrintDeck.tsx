import { onCleanup, onMount } from 'solid-js'
import type { Document } from '../core/model/deck'
import { documentType } from '../core/model/page'
import type { PdfLayout } from '../core/model/resources/pdf-layout'
import { fitSlots } from '../render/fit'
import { cancelMath, requireMath } from '../render/math/math-dom'
import type { AnimationPlan } from '../render/motion/animation-isolation'
import { holdPictures } from '../render/motion/still-pictures'
import { renderNotes } from '../render/notes'
import { renderSlide } from '../render/slide'
import { requireCssImages } from '../render/styles/css-images'
import { ownSvgIds } from '../render/svg-ids'
import { requireTextFonts } from '../render/text/text-fonts'
import { addMathTextLayer } from './math-text-layer'
import type { ExportProgress } from './progress'
import { cancelStaticAnimations, freezeAnimations } from './static-animation'
import { type FullSizeRoom, fittedTextIn, fullSizeRoom } from './text-fit-diagnostics'
import { assertExportable } from './validation'
import './print.css'

export interface PrintedTextFit {
  page: number
  kind: 'title' | 'references' | 'text'
  /** The box's `#id`, when it has one. */
  id?: string
  percent: number
  /** How much wider or taller the box must be for its text to fit at full size. */
  room: FullSizeRoom
}

export interface PrintDeckProps {
  mathRenderer?: import('../render/context').RenderContext['mathRenderer']
  animationContext?: AnimationPlan | undefined
  /** The deck as it is now, saved or not (EXP-003). */
  deck: Document
  base?: string | undefined
  images?: ReadonlyMap<string, string> | undefined
  tables?: import('../render/context').RenderContext['tables']
  /**
   * PDF print layout (EXP-001): `'slides'` (default, 1 page per slide, no notes),
   * `'notes'` (A4 slide + speaker notes), `'handout-2'` (A4 2-up), or `'handout-4'` (A4 4-up).
   */
  layout?: PdfLayout | undefined
  /**
   * False: the formulas get no hidden text, for pictures of the pages rather than a PDF, where it
   * has no use (EXP-001).
   */
  mathText?: boolean | undefined
  /** Undefined means the optional fitting check could not be completed. */
  onTextFit?: (fits: readonly PrintedTextFit[] | undefined) => void
  /**
   * Hears each page drawn and the wait for images, fonts and formulas (EXP-006), and may hold
   * the drawing while the page repaints.
   */
  progress?: ExportProgress | undefined
  /** The snapshot is ready, just before any notice about it and the print dialog. */
  onDrawn?: () => void
  /** Printing is over, whether to a PDF or not. */
  onDone: () => void
  /** A failed snapshot is not printed; the caller reports it and releases the view. */
  onError: (error: unknown) => void
}

/**
 * The deck laid out for printing to PDF (EXP-001, ADR-0006): every slide
 * drawn as in the editor, one per page at the deck's own size (on paper,
 * the paper's size, PAGE-005), without the
 * speaker notes, which a slide never draws. It sits directly in the page's
 * body, so printing can leave out everything else. It waits for images and
 * fonts, opens the browser's print dialog, and goes when printing is over.
 */
export function PrintDeck(props: PrintDeckProps) {
  onMount(() => {
    const mathRenderer = props.mathRenderer
    assertExportable(props.deck, props.animationContext, props)
    const layout: PdfLayout = props.layout ?? 'slides'
    const isHandout = layout !== 'slides'
    const { width, height, print } = props.deck.page
    // Paper prints at the size it was written in, screens at their pixels (PAGE-005, EXP-001).
    const size = print ?? { width: `${width}px`, height: `${height}px` }
    const host = document.createElement('div')
    host.className = 'print-deck'
    if (isHandout) host.dataset.layout = layout
    host.style.setProperty('--page-width', size.width)
    host.style.setProperty('--page-height', size.height)
    // The page size comes from the deck, so it is set here rather than in the stylesheet.
    const page = document.createElement('style')
    page.textContent = isHandout
      ? '@page { size: 210mm 297mm; margin: 0; }'
      : `@page { size: ${size.width} ${size.height}; margin: 0; }`

    let active = true
    let frame = 0
    let timer = 0
    const done = () => props.onDone()
    window.addEventListener('afterprint', done)
    onCleanup(() => {
      active = false
      cancelMath(host)
      cancelAnimationFrame(frame)
      clearTimeout(timer)
      window.removeEventListener('afterprint', done)
      host.remove()
    })
    const slides = props.deck.slides
    /** Every page drawn into the offscreen copy; without a listener, all at once. */
    const draw = async () => {
      const pages: string[] = []
      for (const [index, slide] of slides.entries()) {
        const held = props.progress?.({ phase: 'write', page: index + 1, total: slides.length })
        if (held) await held
        if (!active) return false
        pages.push(
          renderSlide(slide, {
            base: props.base,
            images: props.images,
            tables: props.tables,
            mathRenderer,
            kind: documentType(props.deck.page),
            animationContext: props.animationContext?.sheets.get(slide.content),
          }),
        )
      }
      if (!isHandout) {
        host.innerHTML = pages.join('')
      } else {
        // A4 portrait at 96dpi is ~793.7px × 1122.5px. Compute exact slide scale inside each slot.
        const slotSize =
          layout === 'notes'
            ? { w: 680, h: 400 }
            : layout === 'handout-2'
              ? { w: 680, h: 455 }
              : { w: 330, h: 455 }
        const scale = Math.min(slotSize.w / Math.max(1, width), slotSize.h / Math.max(1, height))
        const frameW = Math.round(width * scale)
        const frameH = Math.round(height * scale)
        const wrapSlide = (slideHtml: string, idx: number) =>
          `<div class="print-handout-cell"><div class="print-slot-frame" style="width:${frameW}px;height:${frameH}px"><div class="print-slot-scale" style="width:${width}px;height:${height}px;transform:scale(${scale})">${slideHtml}</div></div><div class="print-handout-num">${idx + 1} / ${slides.length}</div></div>`
        if (layout === 'notes') {
          const sheets = slides.map((slide, idx) => {
            const notesHtml = renderNotes(slide, {
              base: props.base,
              images: props.images,
              mathRenderer,
            })
            return `<section class="print-sheet print-sheet-notes">${wrapSlide(pages[idx] ?? '', idx)}<div class="print-notes">${notesHtml}</div></section>`
          })
          host.innerHTML = sheets.join('')
        } else {
          const perPage = layout === 'handout-2' ? 2 : 4
          const sheets: string[] = []
          for (let i = 0; i < slides.length; i += perPage) {
            const chunk = pages.slice(i, i + perPage).map((html, off) => wrapSlide(html, i + off))
            sheets.push(
              `<section class="print-sheet print-sheet-handout" data-per-page="${perPage}">${chunk.join('')}</section>`,
            )
          }
          host.innerHTML = sheets.join('')
        }
      }
      // Static output intentionally uses only the validated base sheets. The isolation plan's
      // shadow sheet holds animation alone, so never install it in the print clone.
      freezeAnimations(host)
      // The editor draws the same diagrams, hidden in print; the printed ones keep their own IDs.
      host.prepend(page)
      // display:none does not request fonts used only by this clone. Lay it out
      // offscreen before reading fonts.ready, without exposing it to input or AT.
      host.inert = true
      host.setAttribute('aria-hidden', 'true')
      host.style.cssText += 'display: block; position: fixed; left: -100000px; top: 0;'
      document.body.append(host)
      cancelStaticAnimations(host)
      host.getBoundingClientRect()
      const waiting = ready()
      // Said once the waits have begun; a failure while the notice is drawn is met below.
      waiting.catch(() => {})
      const held = props.progress?.({ phase: 'finish' })
      if (held) await held
      await waiting
      return active
    }
    const ready = () => {
      const images = [...host.querySelectorAll('img')].map((image) =>
        image.decode().catch(() => {}),
      )
      return Promise.all([
        ...images,
        // Paper does not move: an animated picture prints its first frame (LANG-034).
        holdPictures(host, true),
        requireCssImages(host),
        requireTextFonts(host).then(() => document.fonts.ready),
        requireMath(host, { renderer: mathRenderer, current: () => active }),
      ])
    }
    void draw()
      .then((drawn) => {
        if (!drawn || !active) return
        props.onDrawn?.()
        ownSvgIds(host, 'print')
        cancelStaticAnimations(host)
        // Measure the same snapshot being printed. It is offscreen and excluded from accessibility,
        // but visible to the shared geometry check so it can distinguish genuinely hidden text.
        fitSlots(host)
        let needsNotice = false
        if (props.onTextFit) {
          let fits: readonly PrintedTextFit[] | undefined
          try {
            fits = [...host.querySelectorAll<HTMLElement>('.slide')].flatMap((slide, index) =>
              fittedTextIn(slide).map(
                ({ element, share }): PrintedTextFit => ({
                  page: index + 1,
                  kind:
                    element.dataset.slot === 'references'
                      ? 'references'
                      : element.dataset.tag === 'title' || element.dataset.slot === 'title'
                        ? 'title'
                        : 'text',
                  ...(element.id ? { id: element.id } : {}),
                  percent: Number((share * 100).toFixed(1)),
                  room: fullSizeRoom(element),
                }),
              ),
            )
          } catch {
            fits = undefined
          }
          needsNotice = fits === undefined || fits.length > 0
          try {
            props.onTextFit(fits)
          } catch {
            // An optional notice must not prevent printing the already prepared snapshot.
          }
        }
        // After fitting and measuring, so the formulas' text changes neither (EXP-001).
        if (props.mathText !== false) addMathTextLayer(host)
        for (const name of ['display', 'position', 'left', 'top']) host.style.removeProperty(name)
        host.inert = false
        host.removeAttribute('aria-hidden')
        if (!needsNotice) return window.print()
        // Give the nonblocking warning a chance to paint before the browser's print dialog.
        // A timer fallback keeps printing available if the tab becomes hidden before the frame.
        let printed = false
        const print = () => {
          if (!active || printed) return
          printed = true
          window.print()
        }
        timer = window.setTimeout(print, 250)
        frame = requestAnimationFrame(() => {
          clearTimeout(timer)
          timer = window.setTimeout(print, 0)
        })
      })
      .catch((error: unknown) => {
        if (!active) return
        active = false
        window.removeEventListener('afterprint', done)
        host.remove()
        try {
          props.onError(error)
        } finally {
          props.onDone()
        }
      })
  })
  return null
}
