/**
 * One page to HTML: a page-sized section holding its komas (RND-001, RND-007 to RND-010). Ranges
 * are relative to the page, and the section says where it starts in the deck (RND-011), so the
 * HTML of an unchanged page can be reused as is (RND-014).
 *
 * What is a koma or a note is the model's call (`core/model/deck.ts`); this only draws it.
 */
import { text as nodeText } from '../core/lang/tree'
import type { Slide, SlideContent } from '../core/model/deck'
import type { DocumentType } from '../core/model/page'
import { chartVersion } from './chart/chart'
import { highlightVersion } from './code/highlight'
import type { RenderContext } from './context'
import { diagramVersion } from './diagram/diagram'
import { escapeHtml } from './html'
import type { AnimationSheet } from './motion/animation-isolation'
import { renderKomaPage } from './page'
import { scopedStyles, slideStyleId } from './styles/scoped-styles'

export interface RenderOptions {
  mathRenderer?: RenderContext['mathRenderer']
  /** Prevalidated animation context for this slide. */
  animationContext?: AnimationSheet | undefined
  tables?: RenderContext['tables']
  /** The deck file's URL, for relative image paths (RND-006). */
  base?: string | undefined
  /** Images of an opened folder by their path in it (RND-006). */
  images?: ReadonlyMap<string, string> | undefined
  /** What the page is for, which picks the theme's values for it (PAGE-004); a slide when not given. */
  kind?: DocumentType | undefined
  /**
   * The document's CSS is in one sheet the view shares among its pages (`sharedDocumentCss`),
   * so the page carries only its own (SRC-004). Exports carry both, as they always have.
   */
  shareDocumentCss?: boolean | undefined
}

interface Cached {
  mathRenderer: RenderContext['mathRenderer']
  tables: RenderContext['tables']
  html: string
  base: string | undefined
  images: ReadonlyMap<string, string> | undefined
  version: number
  values: string
}

/** Changes whenever more code can be coloured or more diagrams drawn. */
export const drawnVersion = () => highlightVersion() + diagramVersion() + chartVersion()

/** Slide HTML by content, redrawn when the base URL, the folder's images, or what can be drawn changes. */
const cache = new WeakMap<SlideContent, Cached>()

/**
 * The inside of a slide's section. It does not depend on where the slide sits
 * in the deck, so a view can keep it while only the slide's offset changes.
 */
export function renderSlideBody(slide: Slide, options: RenderOptions = {}): string {
  const { base, images, tables } = options
  const version = drawnVersion()
  const values = JSON.stringify([
    slide.values ?? null,
    slide.skip === true,
    slide.stepEffect ?? null,
  ])
  let cached = cache.get(slide.content)
  if (
    !cached ||
    cached.base !== base ||
    cached.images !== images ||
    cached.tables !== tables ||
    cached.mathRenderer !== options.mathRenderer ||
    cached.version !== version ||
    cached.values !== values
  ) {
    // A page of Koma text is drawn from its komas (ADR-0015).
    const html = renderKomaPage(slide, options)
    cached = {
      html,
      base,
      images,
      tables,
      version,
      values,
      mathRenderer: options.mathRenderer,
    }
    cache.set(slide.content, cached)
  }
  return (
    scopedStyles(slide, options.animationContext, options, options.shareDocumentCss) + cached.html
  )
}

/** The page settings' `class`, put on the outer slide so document CSS can select it with `page.name` (LANG-020). */
function slidePageClasses(slide: Slide): string[] {
  return slide.content.root
    ? (nodeText(slide.content.root, 'class')?.split(/\s+/).filter(Boolean) ?? [])
    : []
}

/**
 * Keep a drawn slide frame's page classes in step with its page settings; other classes stay.
 * `classes` draws the page as if its settings said those instead, as a page style's preview
 * does (FP-020); the source is not read for them.
 */
/**
 * Sets or removes one `data-*` attribute only when its value changes. Writing the same value
 * still counts as a change to the browser, which then works out the page's style again.
 */
export function setData(element: HTMLElement, key: string, value: string | undefined) {
  if (value === undefined) {
    if (key in element.dataset) delete element.dataset[key]
  } else if (element.dataset[key] !== value) element.dataset[key] = value
}

export function syncSlidePageClasses(
  section: HTMLElement,
  slide: Slide | undefined,
  classes: readonly string[] = slide ? slidePageClasses(slide) : [],
) {
  const next = classes.filter((name) => name !== 'slide')
  const previous = section.dataset.pageClasses?.split(' ').filter(Boolean) ?? []
  for (const name of previous) if (!next.includes(name)) section.classList.remove(name)
  for (const name of next) if (!section.classList.contains(name)) section.classList.add(name)
  setData(section, 'pageClasses', next.length ? next.join(' ') : undefined)
  setData(section, 'pageLayout', slide?.pageLayout || undefined)
  // A page whose language no one wrote keeps the titles' leading of no language (THM-017).
  setData(section, 'langDefault', slide?.langDefault ? '' : undefined)
}

export function renderSlide(slide: Slide, options: RenderOptions = {}): string {
  const kind = ` data-document-type="${options.kind ?? 'slide'}"`
  const transition =
    (options.kind === undefined || options.kind === 'slide') &&
    (slide.transition === 'fade' || slide.transition === 'push')
      ? ` data-koma-transition="${slide.transition}"`
      : ''
  const lang = slide.lang ? ` lang="${escapeHtml(slide.lang)}"` : ''
  const scope = slideStyleId(slide)
  const styles = scope ? ` data-koma-css="${scope}"` : ''
  const pageClasses = slidePageClasses(slide).join(' ')
  const classes = pageClasses ? `slide ${escapeHtml(pageClasses)}` : 'slide'
  // The page's layout, which `@layout name { page { … } }` selects (LANG-026).
  const layout = slide.pageLayout ? ` data-page-layout="${escapeHtml(slide.pageLayout)}"` : ''
  const langDefault = slide.langDefault ? ' data-lang-default' : ''
  return `<section class="${classes}"${styles}${layout} data-slide-from="${slide.from}"${kind}${transition}${lang}${langDefault}>${renderSlideBody(slide, options)}</section>`
}
