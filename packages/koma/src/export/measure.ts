import type { Document } from '../core/model/deck'
import { documentType } from '../core/model/page'
import type { VectorImages } from '../render/context'
import { fitSlots } from '../render/fit'
import { cancelMath, requireMath } from '../render/math/math-dom'
import type { AnimationPlan } from '../render/motion/animation-isolation'
import { renderSlide } from '../render/slide'
import { cssImageUrls } from '../render/styles/css-images'
import { requirePhraseBreaks } from '../render/text/auto-phrase-fallback'
import { requireTextFonts } from '../render/text/text-fonts'
import { hexOf } from './look'
import { frameOf, frameTree } from './measure/measure-frames'
import { imageOf, pictureLinesOf } from './measure/measure-images'
import { flowColumnRulesOf, pageEdgesOf, splitRulesOf } from './measure/measure-page'
import { placeIn } from './measure/measure-place'
import type { MeasuredLayout, MeasuredSlide } from './measure/measure-types'
import { turnTimingOf } from './measure-motion'
import { assertPptxDecorations, assertShadowsCarried } from './pptx/pptx-decoration'
import { PptxLimitError } from './pptx/pptx-limit'
import { pptxNotes } from './pptx/pptx-notes'
import { measurePalette } from './pptx/pptx-palette'
import { freezeAnimations, stillPseudoElements } from './static-animation'
import { assertExportable } from './validation'

export { captioned } from './measure/measure-frames'
export type {
  Connector,
  CurveShape,
  DrawnImage,
  Frame,
  MeasuredSlide,
  Picture,
} from './measure/measure-types'

/**
 * Lays every slide out as it is drawn, out of sight, and measures each slot
 * of its layout, each box and each value (LYT-009): where it is, how big,
 * and its text with its headings, emphasis, code and lists. Inline formulas
 * read as the math they show (EXP-005); display formulas and diagrams are measured as pictures.
 * A box that cannot be placed is drawn in its slot, so it is measured there.
 * Its pictures are measured once they are loaded (AST-007).
 */
export async function measureSlides(
  deck: Document,
  options: {
    animationContext?: AnimationPlan | undefined
    base?: string | undefined
    images?: ReadonlyMap<string, string> | undefined
    tables?: import('../render/context').RenderContext['tables']
    mathRenderer?: import('../render/context').RenderContext['mathRenderer']
    /** Hears each page before it is laid out, and may hold the work while the page repaints. */
    progress?: ((page: number, total: number) => void | Promise<void>) | undefined
  },
): Promise<MeasuredSlide[]> {
  assertExportable(deck, options.animationContext, options)
  await (options.images as VectorImages)?.ready
  // The pages are drawn one at a time in `host`, inside a frame that keeps their pseudo-elements
  // still for the whole export: a style sheet put in the document for each page would make the
  // browser work out the style of the whole app again, once a page (SRC-004).
  const frame = document.createElement('div')
  frame.inert = true
  frame.setAttribute('aria-hidden', 'true')
  frame.style.cssText = 'position: fixed; left: -100000px; top: 0;'
  frame.style.setProperty('--page-width', `${deck.page.width}px`)
  frame.style.setProperty('--page-height', `${deck.page.height}px`)
  const host = document.createElement('div')
  frame.append(stillPseudoElements(frame), host)
  document.body.append(frame)
  try {
    const measured: MeasuredSlide[] = []
    // Each layout's decorations, measured once as a page of their own (THM-016).
    const layouts = new Map<object, MeasuredLayout>()
    for (const slide of deck.slides) {
      await options.progress?.(measured.length + 1, deck.slides.length)
      const page = await measureOne(slide, measured.length + 1)
      const drawn = slide.decorations
      if (drawn && !layouts.has(drawn)) {
        const { decorations: _, values: __, ...rest } = slide
        const own = await measureOne({ ...rest, content: drawn }, measured.length + 1)
        layouts.set(drawn, {
          name: slide.pageLayout ?? '',
          frames: own.frames,
          images: own.images,
          ...(own.splitRules ? { splitRules: own.splitRules } : {}),
        })
      }
      const layout = drawn && layouts.get(drawn)
      measured.push(layout ? { ...page, layout } : page)
    }
    return measured
  } finally {
    cancelMath(host)
    frame.remove()
  }

  async function measureOne(slide: Document['slides'][number], at: number): Promise<MeasuredSlide> {
    {
      const checked = options.animationContext?.sheets.get(slide.content)
      host.innerHTML = renderSlide(slide, {
        ...options,
        kind: documentType(deck.page),
        animationContext: checked,
      })
      const section = host.querySelector<HTMLElement>('.slide')
      if (!section) return { frames: [], images: [], notes: '' }
      // The theme's decorations go with the page's layout, measured apart (THM-016).
      section.querySelector(':scope > .page-decorations')?.remove()
      if (section.querySelector('.koma.line:not(.box)'))
        throw new PptxLimitError(at, 'a line inside another element')
      if (section.querySelector('.koma.curve:not(.box)'))
        throw new PptxLimitError(at, 'a curve inside another element')
      if (cssImageUrls(host).length) throw new PptxLimitError(at, 'a CSS background image')
      // Do not install animation-only shadow sheets in the static measurement clone.
      freezeAnimations(host, { pseudoElements: false })
      await requireMath(host, { renderer: options.mathRenderer })
      const pictures = [...section.querySelectorAll('img')]
      // One that cannot be loaded is left out, as the canvas shows it broken.
      await Promise.all(pictures.map((img) => img.decode().catch(() => undefined)))
      // The fonts this slide asks for, such as the math's, are in before its text is measured:
      // laid out first, so the browser knows which to load.
      section.getBoundingClientRect()
      await requirePhraseBreaks(section)
      await requireTextFonts(host)
      await document.fonts.ready
      // Measured as drawn: text that does not fit its slot shrinks within it (LYT-017).
      fitSlots(section)
      const shadowed = assertPptxDecorations(section, at)
      const images = pictures
        .filter((img) => img.naturalWidth > 0)
        .map((img) => imageOf(img, section))
      // What the page holds without x or y is laid out in its page flow, as a slot's text is in
      // the slot (LANG-008); each is exported once, from where it is drawn.
      const slots = section.querySelectorAll<HTMLElement>(
        '.flow.slot[data-slot], .flow[data-page-flow]',
      )
      const boxes = [
        // An element nothing defines is a plain box with no range to select it by (LANG-006).
        ...section.querySelectorAll<HTMLElement>(
          '.box[data-from]:not(.box-invalid), .box[data-unknown-tag]',
        ),
      ].filter((box) => !box.closest('.slot, [data-page-flow]'))
      const values = section.querySelectorAll<HTMLElement>('.value[data-value]')
      const frames = [
        ...[...slots].flatMap((slot) =>
          // Canonical references wrap as complete items; each keeps its measured row and column.
          slot.dataset.slot === 'references'
            ? [...slot.querySelectorAll<HTMLElement>(':scope > .footnote')].map((note) =>
                frameOf(note, placeIn(note, section)),
              )
            : frameTree(slot, section, at),
        ),
        ...boxes.flatMap((box) => frameTree(box, section, at, true)),
        ...[...values].map((value) => ({
          ...frameOf(value, placeIn(value, section)),
          oneLine: true as const,
          ...(value.dataset.value === 'page' ? { field: 'slide-number' as const } : {}),
        })),
        ...pictureLinesOf(section),
      ]
      assertShadowsCarried(shadowed, at)
      const noteRuns = pptxNotes(slide)
      const notes = noteRuns.map((run) => run.text).join('')
      const background = hexOf(getComputedStyle(section).backgroundColor)
      const edges = pageEdgesOf(section, at)
      const splitRules = [...splitRulesOf(section), ...flowColumnRulesOf(section)]
      const transition = turnTimingOf(section)
      const theme = deck.themeFolder?.split(/[/\\]/u).filter(Boolean).at(-1) ?? deck.theme
      const palette =
        at === 1
          ? measurePalette(
              section,
              deck.themeTitle ?? theme.charAt(0).toUpperCase() + theme.slice(1),
            )
          : undefined
      return {
        ...(palette ? { palette } : {}),
        ...(transition ? { transition } : {}),
        ...(background ? { background } : {}),
        ...(edges.length > 0 ? { edges } : {}),
        frames,
        ...(splitRules.length > 0 ? { splitRules } : {}),
        images,
        notes,
        ...(noteRuns.some((run) => run.quiet) ? { noteRuns } : {}),
      }
    }
  }
}
