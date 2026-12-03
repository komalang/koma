import { parseKomaCss } from '../../core/lang/css/css-syntax'
/** Document CSS is data, checked before being installed and confined to one rendered slide. */

import * as csstree from 'css-tree'
import { type Document, pageIdentity, type Slide } from '../../core/model/deck'
import { compileKomaStyle } from '../../core/model/koma-style'
import { standInUrl } from '../../core/model/resources/picture-size'
import type { VectorImages } from '../context'
import type { AnimationPlan, AnimationSheet } from '../motion/animation-isolation'
import { scopeKeyframes } from '../motion/keyframe-scope'
import { inThemeLayer } from './theme-layer'

export interface CssImageContext {
  images?: ReadonlyMap<string, string> | undefined
  base?: string | undefined
}
/**
 * A picture the CSS names, by the rule a drawn picture follows: the folder's copy; while it is
 * still arriving, an empty stand-in; never one beside the deck's URL when it will not come or
 * could not be read (RND-006, GH-004).
 */
function imageResolver(context: CssImageContext) {
  const images = context.images as VectorImages | undefined
  return (path: string) => {
    const local = images?.get(path)
    if (local !== undefined) return local
    if (images?.arriving?.has(path)) {
      const size = images.arriving.get(path)
      return size === null ? undefined : standInUrl(size ?? {})
    }
    if (images?.unavailable?.has(path) || images?.localOnly || !context.base) return undefined
    return new URL(path, context.base).href
  }
}
const scopes = new WeakMap<object, string>()
let serial = 0
export function slideStyleId(slide: Slide): string | undefined {
  if (!slide.css?.document && !slide.css?.page) return undefined
  // A page that only moved in the file keeps its name, so it draws the same (SRC-004).
  const page = pageIdentity(slide.content)
  let id = scopes.get(page)
  if (!id) {
    id = `koma-css-${++serial}`
    scopes.set(page, id)
  }
  return id
}

/** Sources already asked about, with their answers: every page asks of the document's CSS. */
const keyframesSources = new Map<string, boolean>()

/** Detect actual at-rules, excluding text in comments and strings. */
export function hasKeyframesSource(source: string): boolean {
  const known = keyframesSources.get(source)
  if (known !== undefined) return known
  // A few sources are current at a time: the document's, and each page's own.
  if (keyframesSources.size >= 256) keyframesSources.clear()
  const found = findsKeyframes(source)
  keyframesSources.set(source, found)
  return found
}

function findsKeyframes(source: string): boolean {
  try {
    const sheet = parseKomaCss(source)
    return !!csstree.find(
      sheet,
      (node) =>
        node.type === 'Atrule' && /^(?:-webkit-)?keyframes$/i.test(csstree.ident.decode(node.name)),
    )
  } catch {
    return false
  }
}

/**
 * A picture or font the checked theme holds, written into its CSS: what it holds says nothing of
 * animations, and a theme's fonts written so can make its CSS longer than the parser reads right.
 */
const INLINE_DATA = /url\((["']?)data:[^"')\s]*\1\)/gi

/** A checked theme with no animation declarations cannot contend for keyframe names. */
export function isAnimationFreeTheme(source: string): boolean {
  try {
    const sheet = parseKomaCss(source.replace(INLINE_DATA, 'url(data:)'), {
      parseCustomProperty: true,
      onParseError: () => {
        throw Error('Invalid CSS')
      },
    })
    return !csstree.find(sheet, (node) => {
      if (node.type === 'Atrule')
        return /^(?:-webkit-)?keyframes$/i.test(csstree.ident.decode(node.name))
      if (node.type === 'Declaration')
        return /^(?:all|(?:-webkit-)?animation(?:-|$))/i.test(csstree.ident.decode(node.property))
      return node.type === 'Raw'
    })
  } catch {
    return false
  }
}

export function hasScopedKeyframes(slide: Slide): boolean {
  return !!slide.css && [slide.css.document, slide.css.page].some(hasKeyframesSource)
}

type CheckedCss = { css: string[]; problems: string[] }

/**
 * A page's style sheets as last checked, with the pictures they named and what each resolved
 * to: drawing a page compiles the document's CSS for it, and every page of a deck is drawn again
 * on each edit, so an unchanged page reuses its sheets while its sources and pictures are the
 * same (SRC-004).
 */
const checkedSheets = new WeakMap<
  object,
  {
    id: string
    document: string
    page: string
    keyframesAllowed: boolean
    themeLayer: boolean
    resolved: Map<string, string | undefined>
    checked: CheckedCss
  }
>()

/** The style element written for each checked sheet, which a page drawn again reuses. */
const styleElements = new WeakMap<CheckedCss, string>()

/** Compile both sources together when keyframe names must be unique to this page. */
function checkSlideCss(
  slide: Slide,
  id: string,
  context: CssImageContext = {},
  css: Slide['css'] = slide.css,
): CheckedCss {
  if (!css) return { css: [], problems: [] }
  const { document, page } = css
  const keyframesAllowed = !!css.keyframesAllowed
  const resolve = imageResolver(context)
  const key = pageIdentity(slide.content)
  const kept = checkedSheets.get(key)
  if (
    kept &&
    kept.id === id &&
    kept.document === document &&
    kept.page === page &&
    kept.keyframesAllowed === keyframesAllowed &&
    kept.themeLayer === !!css.themeLayer &&
    [...kept.resolved].every(([path, url]) => resolve(path) === url)
  )
    return kept.checked
  const resolved = new Map<string, string | undefined>()
  const checked = compileSlideCss(css, id, (path) => {
    const url = resolve(path)
    resolved.set(path, url)
    return url
  })
  checkedSheets.set(key, {
    id,
    document,
    page,
    keyframesAllowed,
    themeLayer: !!css.themeLayer,
    resolved,
    checked,
  })
  return checked
}

function compileSlideCss(
  css: NonNullable<Slide['css']>,
  id: string,
  resolve: (path: string) => string | undefined,
): CheckedCss {
  let document = css.document
  let page = css.page
  const animated = [document, page].some(hasKeyframesSource)
  if (animated) {
    if (!css.keyframesAllowed)
      return {
        css: [],
        problems: ['Document/page CSS: keyframes with an external theme are not supported yet'],
      }
    const scoped = scopeKeyframes([document, page], id)
    if (scoped.problems.length)
      return {
        css: [],
        problems: scoped.problems.map((problem) => `Document/page CSS: ${problem}`),
      }
    ;[document, page] = [scoped.css[0] ?? '', scoped.css[1] ?? '']
  }
  const first = document
    ? compileKomaStyle(document, id, 'slide', {
        scopedKeyframes: animated,
        resolve,
      })
    : { css: '', problems: [] }
  const second = page
    ? compileKomaStyle(page, id, 'slide', {
        scopedKeyframes: animated,
        resolve,
      })
    : { css: '', problems: [] }
  // Both sheets share names: never apply one half of an invalid animated pair.
  const problems = [
    ...first.problems.map((problem) => `Document CSS: ${problem}`),
    ...second.problems.map((problem) => `Page CSS: ${problem}`),
  ]
  // A theme document's own CSS is theme CSS (THM-021).
  const shared = css.themeLayer ? inThemeLayer(first.css) : first.css
  return { css: animated && problems.length ? [] : [shared, second.css], problems }
}
/** The id each document CSS source is shared under, by the deck's URL and the source, the latest last. */
const documentIds = new Map<string, string>()
let documentSerial = 0
function documentStyleId(source: string, base: string | undefined, themeLayer: boolean): string {
  // The pictures it names are found beside the deck: one deck's sheet is not another's. A theme
  // document's sheet is drawn in the theme layer (THM-021), so it is not the same sheet either.
  const key = `${base ?? ''}\n${themeLayer ? 'theme' : 'deck'}\n${source}`
  let id = documentIds.get(key)
  if (id) return id
  id = `koma-doc-css-${++documentSerial}`
  documentIds.set(key, id)
  // Each edit of a deck's CSS is a new source; the oldest are let go.
  for (const old of documentIds.keys()) {
    if (documentIds.size <= 32) break
    documentIds.delete(old)
  }
  return id
}

/** Each shared document sheet as last compiled, with the pictures it named, by its id. */
const sharedSheets = new Map<string, { resolved: Map<string, string | undefined>; css: string }>()

/**
 * The document CSS of `slide` compiled once for every page that shares it, under its own scope
 * (`data-koma-doc-css`), or nothing when the page has none or its CSS has keyframes, which are
 * made unique to each page. On a screen, every page carrying a copy of the document's rules made
 * each style recalculation match them once a page (SRC-004); a view that installs this sheet in
 * front of its pages draws them with `shareDocumentCss`. Rules from the document stay before the
 * page's own, as in one page's sheet.
 */
export function sharedDocumentCss(
  slide: Slide,
  context: CssImageContext = {},
): { id: string; css: string } | undefined {
  const css = slide.css
  if (!css?.document || [css.document, css.page].some(hasKeyframesSource)) return undefined
  const id = documentStyleId(css.document, context.base, !!css.themeLayer)
  const resolve = imageResolver(context)
  const kept = sharedSheets.get(id)
  if (kept && [...kept.resolved].every(([path, url]) => resolve(path) === url))
    return { id, css: kept.css }
  const resolved = new Map<string, string | undefined>()
  const compiled = compileKomaStyle(css.document, id, 'slide', {
    scopeAttribute: 'data-koma-doc-css',
    resolve: (path) => {
      const url = resolve(path)
      resolved.set(path, url)
      return url
    },
  })
  const sheet = (css.themeLayer ? inThemeLayer(compiled.css) : compiled.css).replace(
    /<(\/style)/gi,
    '\\3c $1',
  )
  if (!kept && sharedSheets.size >= 32) sharedSheets.clear()
  sharedSheets.set(id, { resolved, css: sheet })
  return { id, css: sheet }
}

export function scopedStyles(
  slide: Slide,
  animationContext?: AnimationSheet,
  context: CssImageContext = {},
  /** The document's CSS is in a sheet the view shares among its pages: only the page's own here. */
  shareDocumentCss = false,
): string {
  const id = slideStyleId(slide)
  if (!id || !slide.css) return ''
  if (animationContext) {
    const bases = animationContext.bases.join('\n').replace(/<(\/style)/gi, '\\3c $1')
    return `<style data-koma-styles="${id}">${bases}</style>`
  }
  const shared = shareDocumentCss && sharedDocumentCss(slide, context) !== undefined
  if (shared && !slide.css.page) return ''
  const checked = shared
    ? checkSlideCss(slide, id, context, { ...slide.css, document: '' })
    : checkSlideCss(slide, id, context)
  let element = styleElements.get(checked)
  if (element === undefined) {
    const css = checked.css.join('\n').replace(/<(\/style)/gi, '\\3c $1')
    element = `<style data-koma-styles="${id}">${css}</style>`
    styleElements.set(checked, element)
  }
  return element
}
export function scopedStyleProblems(
  deck: Document,
  animationContext?: AnimationPlan,
  context: CssImageContext = {},
): string[] {
  return deck.slides
    .flatMap((slide, index) => {
      if (animationContext?.sheets.has(slide.content)) return []
      const id = slideStyleId(slide)
      return id && slide.css
        ? checkSlideCss(slide, id, context).problems.map((problem) =>
            problem.startsWith('Page CSS:')
              ? problem.replace('Page CSS:', `Page ${index + 1} CSS:`)
              : problem,
          )
        : []
    })
    .filter((p, index, all) => all.indexOf(p) === index)
}
