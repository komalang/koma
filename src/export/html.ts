import type { Document } from '../core/model/deck'
import { documentType } from '../core/model/page'
import type { VectorImages } from '../render/context'
import { sizeCropsLoaded } from '../render/crop'
import {
  FIT_BLOCK_PADDING,
  fitSlots,
  keepFilledRows,
  keepFlowColumns,
  lengthenLastLines,
  markAlignedFrames,
  markShortLines,
} from '../render/fit'
import { escapeHtml } from '../render/html'
import { LASER, laserCss } from '../render/laser'
import { mathCopyScript } from '../render/math/math-copy'
import { requireMath, stampMathLooks } from '../render/math/math-dom'
import type { AnimationPlan } from '../render/motion/animation-isolation'
import {
  createPageTurn,
  motionDuration,
  pageMotionAt,
  pageTurnCss,
} from '../render/motion/page-motion'
import { pictureMotion } from '../render/motion/still-pictures'
import { SHAPE_PLACED } from '../render/shape-text'
import { renderSlide } from '../render/slide'
import { keepRoleColours } from '../render/styles/role-colours'
import { layOutTables } from '../render/table-columns'
import { GLYPH_FRAMES, glyphShiftOf, setGlyphShift } from '../render/text/glyph-centre'
import { inlineTextFont } from '../render/text/text-font-data'
import textFontLicense from '../render/text/text-font-license.json'
import {
  installTextFonts,
  requireTextFontIds,
  type TextFontId,
  textFontRules,
  textFontsIn,
} from '../render/text/text-fonts'
import { inlineCssImages } from './css-images'
import { fileData } from './files'
import type { ExportProgress } from './progress'
import { assertExportable } from './validation'

export interface PreparedHtmlSnapshot {
  markup: string
  css: string
  theme: string | undefined
  width: number
  height: number
  fonts: Set<TextFontId>
  content: DocumentFragment
}

/**
 * Renders `deck` with all styles, images, CSS assets, formulas, tables, and fonts inlined,
 * ready for standalone HTML export (EXP-004) or single-page PNG rasterization (EXP-003).
 */
export async function prepareHtmlSnapshot(
  deck: Document,
  {
    animationContext,
    progress,
    hideAfterFirst = true,
    ...options
  }: {
    base?: string | undefined
    images?: ReadonlyMap<string, string> | undefined
    tables?: import('../render/context').RenderContext['tables']
    mathRenderer?: import('../render/context').RenderContext['mathRenderer']
    signal?: AbortSignal | undefined
    animationContext?: AnimationPlan | undefined
    progress?: ExportProgress | undefined
    hideAfterFirst?: boolean
  },
): Promise<PreparedHtmlSnapshot> {
  assertExportable(deck, animationContext, options)
  const theme = document.documentElement.dataset.deckTheme
  // Capture CSSOM strings before any resource wait; a later edit belongs to another snapshot.
  installTextFonts(document)
  const sheets = [...styleSnapshot(), ...textFontRules(document)]
  const template = document.createElement('template')
  const vectorReady = (options.images as VectorImages)?.ready
  const page = (
    slide: Document['slides'][number],
    images: ReadonlyMap<string, string> | undefined,
  ) =>
    renderSlide(slide, {
      ...options,
      images,
      kind: documentType(deck.page),
      animationContext: animationContext?.sheets.get(slide.content),
    })
  const markup = (images: ReadonlyMap<string, string> | undefined) =>
    deck.slides.map((slide) => page(slide, images)).join('')
  // The font specimen must not cache an in-progress vector map as a completed drawing.
  const first = vectorReady ? undefined : options.images
  const pages: string[] = []
  for (const [index, slide] of deck.slides.entries()) {
    const held = progress?.({ phase: 'write', page: index + 1, total: deck.slides.length })
    if (held) await held
    pages.push(page(slide, first))
  }
  template.innerHTML = pages.join('')
  await progress?.({ phase: 'finish' })
  const snapshot = document.createElement('div')
  snapshot.inert = true
  snapshot.setAttribute('aria-hidden', 'true')
  snapshot.style.cssText = 'position:fixed;left:-100000px;top:0;'
  snapshot.append(template.content.cloneNode(true))
  document.body.append(snapshot)
  const fonts = textFontsIn(snapshot)
  snapshot.remove()
  const fontReady = requireTextFontIds(document, fonts, options.signal)
  await fontReady
  if (vectorReady) {
    await vectorReady
    // PDF vectors become available in this captured map asynchronously. Preserve
    // that existing readiness contract without recapturing a later theme/font.
    template.innerHTML = markup(options.images)
  }
  // The snapshot is detached, so a laid-out copy says which text each formula sits in (RND-003).
  snapshot.replaceChildren(template.content.cloneNode(true))
  document.body.append(snapshot)
  stampMathLooks(snapshot, template.content)
  snapshot.remove()
  await requireMath(template.content, { renderer: options.mathRenderer, signal: options.signal })
  await inlineCssImages(template.content, options.signal)
  // The pictures are read together, then each put in its place.
  const images = [...template.content.querySelectorAll('img')]
  const data = await Promise.all(
    images.map((img) => fileData(new URL(img.getAttribute('src') ?? '', document.baseURI).href)),
  )
  for (const [at, img] of images.entries()) {
    const url = data[at]
    if (url) img.setAttribute('src', url)
    else img.removeAttribute('src')
  }
  // An animation plays, and carries its first frame for a reader who asks for less motion (LANG-034).
  const stills = await Promise.all(
    data.map((url) => (url ? pictureMotion(url).then((motion) => motion?.still) : undefined)),
  )
  for (const [at, img] of images.entries()) {
    const still = stills[at]
    if (still) img.setAttribute('data-koma-still', still)
  }
  // The file is not drawn here, so a cropped picture's stand-in learns its size now (7m).
  await sizeCropsLoaded(template.content)
  layOutTables(template.content, deck.page)
  alignFrames(template.content, deck.page)
  breakLines(template.content, deck.page)
  await fitText(template.content, deck.page)
  for (const [index, slide] of [...template.content.querySelectorAll('.slide')].entries()) {
    if (hideAfterFirst && index > 0) slide.setAttribute('hidden', '')
    const model = deck.slides[index]
    const checked = model && animationContext?.sheets.get(model.content)
    if (checked) {
      const isolatedCss = (await inlined(checked.css, document.baseURI)).replace(
        /<(\/style)/gi,
        '\\3c $1',
      )
      const definition = document.createElement('template')
      definition.setAttribute('data-koma-shadow-sheet', '')
      const style = document.createElement('style')
      style.textContent = isolatedCss
      definition.content.append(style)
      slide.prepend(definition)
      for (const host of [
        slide,
        ...slide.querySelectorAll('.koma[data-tag], .koma[data-from], .page-counter'),
      ]) {
        host.setAttribute('data-koma-shadow-host', '')
        const shadow = document.createElement('template')
        shadow.setAttribute('shadowrootmode', 'open')
        shadow.content.append(document.createElement('slot'))
        host.prepend(shadow)
      }
    }
  }
  const { width, height } = deck.page
  const css = await styles(sheets, fonts, options.signal)
  if (options.signal?.aborted) throw new Error('HTML output snapshot was cancelled')
  return {
    markup: template.innerHTML,
    css,
    theme,
    width,
    height,
    fonts,
    content: template.content,
  }
}

/**
 * The deck as one HTML file that plays by itself (EXP-004): its slides drawn
 * as the editor draws them, with the styles that draw them, and every
 * picture and font they use inside the file, so it opens anywhere with
 * nothing to fetch. A small player shows one slide at a time, as large as
 * the window allows.
 */
export async function buildHtml(
  deck: Document,
  {
    title,
    animationContext,
    progress,
    ...options
  }: {
    base?: string | undefined
    images?: ReadonlyMap<string, string> | undefined
    tables?: import('../render/context').RenderContext['tables']
    mathRenderer?: import('../render/context').RenderContext['mathRenderer']
    signal?: AbortSignal | undefined
    /** What the page is titled (`exportName`). */
    title: string
    animationContext?: AnimationPlan | undefined
    /** Hears each page written and the file being put together (EXP-006). */
    progress?: ExportProgress | undefined
  },
): Promise<string> {
  const { markup, css, theme, width, height, fonts } = await prepareHtmlSnapshot(deck, {
    ...options,
    animationContext,
    progress,
    hideAfterFirst: true,
  })
  // The deck is one document, headed by its name over the pages' titles (LANG-017).
  const name = deck.frontmatter.title ?? ''
  return [
    '<!doctype html>',
    `<html${theme ? ` data-deck-theme="${escapeHtml(theme)}"` : ''}>`,
    '<head>',
    '<meta charset="utf-8">',
    '<meta name="viewport" content="width=device-width, initial-scale=1">',
    ...(fonts.size
      ? [
          '<script type="application/json" id="koma-text-font-license">' +
            JSON.stringify(textFontLicense).replaceAll('<', '\u003c') +
            '</script>',
        ]
      : []),
    `<title>${escapeHtml(title)}</title>`,
    `<style>${css}</style>`,
    `<style>${PLAYER_CSS}
${pageTurnCss}</style>`,
    '</head>',
    '<body>',
    `<main class="player" style="--page-width: ${width}px; --page-height: ${height}px">`,
    ...(name ? [`<h1 class="deck-name">${escapeHtml(name)}</h1>`] : []),
    markup,
    '</main>',
    `<script>${PLAYER_JS.replace('PAGE_WIDTH', String(width))
      .replace('PAGE_HEIGHT', String(height))
      .replace('LASER_SHARE', String(LASER.share))
      .replace('LASER_LEAST', String(LASER.least))}\n${mathCopyScript()}</script>`,
    '</body>',
    '</html>',
  ].join('\n')
}

/** Freeze style text and its resource base synchronously, before asynchronous rendering. */
function styleSnapshot(): { text: string; base: string; font?: TextFontId }[] {
  const out: {
    text: string
    base: string
    font?: TextFontId
    layer?: string
    rules?: string[]
  }[] = []
  const collect = (rules: CSSRuleList, base: string, layer?: string) => {
    for (const rule of rules) {
      if (rule instanceof CSSImportRule) {
        const sheet = rule.styleSheet
        // An imported sheet keeps its layer (THM-021), so it is copied as a layer block. An
        // anonymous or nested layer is not rebuilt; the build inlines every import anyway.
        if (rule.layerName === '' || (rule.layerName !== null && layer))
          out.push({ text: rule.cssText, base })
        else if (sheet) collect(sheet.cssRules, sheet.href ?? base, rule.layerName ?? layer)
      } else if (rule instanceof CSSLayerBlockRule && rule.name && !layer) {
        // Its rules one by one, so a theme's fonts keep only the source every browser reads.
        collect(rule.cssRules, base, rule.name)
      } else if (layer) {
        const text = rule instanceof CSSFontFaceRule ? oneSource(rule.cssText) : rule.cssText
        const last = out.at(-1)
        // Rules in a row of one layer stay in one block.
        if (last?.layer === layer && last.base === base) last.rules?.push(text)
        else out.push({ text: '', base, layer, rules: [text] })
      } else if (rule instanceof CSSFontFaceRule) {
        if (/KaTeX/.test(rule.style.getPropertyValue('font-family'))) continue
        out.push({ text: oneSource(rule.cssText), base })
      } else {
        out.push({ text: rule.cssText, base })
      }
    }
  }
  const stock = document.querySelector<HTMLStyleElement>('style[data-koma-text-fonts]')?.sheet
  for (const sheet of document.styleSheets) {
    if (sheet === stock) continue
    let rules: CSSRuleList
    try {
      rules = sheet.cssRules
    } catch {
      // A sheet from another site cannot be read, and so is not the deck's.
      continue
    }
    collect(rules, sheet.href ?? document.baseURI)
  }
  return out.map(({ text, base, font, layer, rules }) => ({
    text: layer ? `@layer ${layer} {\n${rules?.join('\n') ?? ''}\n}` : text,
    base,
    ...(font ? { font } : {}),
  }))
}

/** SVG math carries its paths; the editor's remaining KaTeX fonts are not export assets. */
async function styles(
  sheets: ReturnType<typeof styleSnapshot>,
  fonts: ReadonlySet<TextFontId>,
  signal?: AbortSignal,
): Promise<string> {
  const out = await Promise.all(
    sheets
      .filter(({ font }) => !font || fonts.has(font))
      .map(async ({ text, base, font }) => {
        if (!font) return inlined(text, base)
        // A missing stock font must never become a successful empty data URL.
        const urls = [...text.matchAll(URL_IN_CSS)]
        for (const match of urls) {
          const url = match[2] as string
          const data = await inlineTextFont(font, new URL(url, base).href, signal)
          text = text.replace(match[0], `url("${data}")`)
        }
        return text
      }),
  )
  // HTML recognizes an end tag case-insensitively even inside a CSS string.
  // A CSS escape preserves the literal '<' without ending the containing style element.
  return out.join('\n').replace(/<(\/style)/gi, '\\3c $1')
}

/** A font's sources cut to its WOFF2, which every browser that plays the file reads. */
function oneSource(css: string): string {
  return css.replace(/src:\s*([^;]+);/, (whole, list: string) => {
    const woff2 = list.split(/,\s*(?=url\()/).find((source) => /format\(["']?woff2/.test(source))
    return woff2 ? `src: ${woff2};` : whole
  })
}

const URL_IN_CSS = /url\(\s*(["']?)([^"')]+)\1\s*\)/g

/** `css` with what its url()s point to inside it; one that cannot be read points nowhere. */
async function inlined(css: string, base: string): Promise<string> {
  const found = [...css.matchAll(URL_IN_CSS)].map((match) => match[2] as string)
  const wanted = [...new Set(found.filter((url) => !/^(?:data:|#)/u.test(url)))]
  if (wanted.length === 0) return css
  const data = new Map<string, string>()
  for (const url of wanted) data.set(url, (await fileData(new URL(url, base).href)) ?? 'data:,')
  return css.replace(URL_IN_CSS, (whole, _quote: string, url: string) =>
    data.has(url) ? `url("${data.get(url)}")` : whole,
  )
}

/** The player's page: black around one slide, scaled to fit. */
const PLAYER_CSS = `
html, body { margin: 0; height: 100%; overflow: hidden; background: #000; }
.player { position: fixed; inset: 0; }
.player > .slide {
  position: absolute;
  left: 50%;
  top: 50%;
  transform: translate(-50%, -50%) scale(var(--fit, 1));
}
.player > .slide[hidden] { display: none; }
.deck-name {
  position: absolute;
  width: 1px;
  height: 1px;
  margin: -1px;
  overflow: hidden;
  clip-path: inset(50%);
  white-space: nowrap;
}
.player.laser-on { cursor: none; }
.embed-controls {
  position: fixed;
  right: 12px;
  bottom: 12px;
  z-index: 20;
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 4px 8px;
  border-radius: 999px;
  background: rgba(15, 23, 42, 0.72);
  color: #f8fafc;
  font: 13px/1 system-ui, -apple-system, sans-serif;
  backdrop-filter: blur(6px);
}
.embed-controls button {
  appearance: none;
  border: 0;
  background: transparent;
  color: inherit;
  cursor: pointer;
  padding: 4px 6px;
  border-radius: 4px;
  font: inherit;
  line-height: 1;
}
.embed-controls button:hover,
.embed-controls button:focus-visible {
  background: rgba(255, 255, 255, 0.18);
  outline: none;
}
.embed-controls button[aria-disabled="true"] {
  opacity: 0.45;
  cursor: not-allowed;
}
.embed-controls .embed-count {
  font-variant-numeric: tabular-nums;
  padding: 0 2px;
}
${laserCss('.laser-dot')}
`

/**
 * The player: keys, clicks and the slide's number in the address, as presenting has them
 * (PRS-001), and the laser pointer on L (PRS-007), its size from render/laser.ts.
 */
const PLAYER_JS = `
(() => {
  // Animated pictures show their first frame while the reader asks for less motion (LANG-034).
  const motion = matchMedia('(prefers-reduced-motion: reduce)')
  const animated = [...document.querySelectorAll('img[data-koma-still]')].map((img) => [img, img.getAttribute('src')])
  const holdPictures = () => {
    for (const [img, src] of animated) img.setAttribute('src', motion.matches ? img.getAttribute('data-koma-still') : src)
  }
  holdPictures()
  motion.addEventListener('change', holdPictures)
  const slides = [...document.querySelectorAll('.player > .slide')]
  const hydrated = new WeakSet()
  const hydrate = (slide) => {
    if (!slide || hydrated.has(slide)) return
    hydrated.add(slide)
    const definition = slide.querySelector(':scope > template[data-koma-shadow-sheet]')
    if (!definition) return
    const css = definition.content.querySelector('style')?.textContent || ''
    let sheet
    try { sheet = new CSSStyleSheet(); sheet.replaceSync(css) } catch { sheet = undefined }
    for (const host of [slide, ...slide.querySelectorAll('[data-koma-shadow-host]')]) {
      let root = host.shadowRoot
      if (!root) {
        const template = host.querySelector(':scope > template[shadowrootmode="open"]')
        if (!template) continue
        root = host.attachShadow({mode:'open'})
        root.append(template.content)
        template.remove()
      }
      try {
        if (!sheet || !('adoptedStyleSheets' in root)) throw Error('No shared stylesheets')
        root.adoptedStyleSheets = [...root.adoptedStyleSheets, sheet]
      } catch {
        const style = document.createElement('style')
        style.textContent = css
        root.prepend(style)
      }
    }
    definition.remove()
  }
  const keys = { ArrowRight: 1, ' ': 1, PageDown: 1, ArrowDown: 1, ArrowLeft: -1, PageUp: -1, ArrowUp: -1 }
  let embedded = false
  try { embedded = window.self !== window.top } catch { embedded = true }
  if (embedded) document.documentElement.dataset.komaEmbedded = 'true'
  let at = 0
  let embedCount = null
  const updateEmbedControls = () => {
    if (embedCount) embedCount.textContent = (at + 1) + ' / ' + slides.length
  }
  const navigation = (${createPageTurn.toString()})(document, () => slides[at], (${motionDuration.toString()}))
  const effectAt = (${pageMotionAt.toString()})
  const show = (n, instant = false) => {
    navigation.finish()
    const to = Math.max(0, Math.min(slides.length - 1, n))
    const effect = instant ? undefined : effectAt(at, to, index => slides[index]?.dataset.komaTransition)
    navigation.turn(effect, to > at ? 'forward' : 'backward', () => {
      at = to
      hydrate(slides[at])
      slides.forEach((slide, i) => { slide.hidden = i !== at })
      updateEmbedControls()
      try { history.replaceState(null, '', '#' + (at + 1)) } catch { /* sandboxed iframe disallows replaceState */ }
    })
  }
  const canFullscreen = () =>
    Boolean(document.fullscreenEnabled && typeof document.documentElement.requestFullscreen === 'function')
  const toggleFullscreen = () => {
    if (!canFullscreen()) return false
    try {
      if (document.fullscreenElement) {
        Promise.resolve(document.exitFullscreen()).catch(() => {})
      } else {
        Promise.resolve(document.documentElement.requestFullscreen()).catch(() => {})
      }
      return true
    } catch {
      return false
    }
  }
  const fit = () => document.documentElement.style.setProperty(
    '--fit', String(Math.min(innerWidth / PAGE_WIDTH, innerHeight / PAGE_HEIGHT)))
  addEventListener('resize', fit)
  const player = document.querySelector('.player')
  if (embedded && player) {
    const bar = document.createElement('div')
    bar.className = 'embed-controls'
    bar.setAttribute('role', 'toolbar')
    bar.setAttribute('aria-label', 'Slide controls')
    const mkBtn = (label, text, onClick, disabled = false) => {
      const b = document.createElement('button')
      b.type = 'button'
      b.textContent = text
      b.setAttribute('aria-label', label)
      if (disabled) b.setAttribute('aria-disabled', 'true')
      b.addEventListener('click', (e) => {
        e.stopPropagation()
        if (!disabled) onClick()
      })
      return b
    }
    const prevBtn = mkBtn('Previous slide', '‹', () => show(at - 1))
    embedCount = document.createElement('span')
    embedCount.className = 'embed-count'
    embedCount.setAttribute('aria-live', 'polite')
    const nextBtn = mkBtn('Next slide', '›', () => show(at + 1))
    const fsBtn = mkBtn('Toggle fullscreen', '⛶', () => { toggleFullscreen() }, !canFullscreen())
    bar.append(prevBtn, embedCount, nextBtn, fsBtn)
    bar.addEventListener('click', (e) => e.stopPropagation())
    document.body.append(bar)
  }
  const dot = document.createElement('div')
  dot.className = 'laser-dot'
  dot.setAttribute('aria-hidden', 'true')
  dot.hidden = true
  document.body.append(dot)
  let laser = false
  const point = (event) => {
    const box = laser && slides[at] ? slides[at].getBoundingClientRect() : undefined
    const inside = box && event.clientX >= box.left && event.clientX <= box.right &&
      event.clientY >= box.top && event.clientY <= box.bottom
    dot.hidden = !inside
    if (!inside) return
    dot.style.left = event.clientX + 'px'
    dot.style.top = event.clientY + 'px'
    dot.style.setProperty('--laser-size', Math.max(LASER_LEAST, box.height * LASER_SHARE) + 'px')
  }
  addEventListener('pointermove', point)
  document.documentElement.addEventListener('pointerleave', () => { dot.hidden = true })
  addEventListener('keydown', (event) => {
    if ((event.key === 'l' || event.key === 'L') && !event.metaKey && !event.ctrlKey && !event.altKey) {
      event.preventDefault()
      laser = !laser
      player.classList.toggle('laser-on', laser)
      if (!laser) dot.hidden = true
      return
    }
    if ((event.key === 'f' || event.key === 'F') && !event.metaKey && !event.ctrlKey && !event.altKey) {
      event.preventDefault()
      toggleFullscreen()
      return
    }
    if (!(event.key === 'Home' || event.key === 'End' || event.key in keys)) return
    navigation.finish()
    const to = event.key === 'Home' ? 0 : event.key === 'End' ? slides.length - 1
      : event.key in keys ? at + keys[event.key] : undefined
    if (to === undefined) return
    event.preventDefault()
    show(to, event.key === 'Home' || event.key === 'End')
  })
  let touchStart = null
  let swipedAt = 0
  addEventListener('touchstart', (event) => {
    if (event.touches.length !== 1) { touchStart = null; return }
    const t = event.touches[0]
    touchStart = { x: t.clientX, y: t.clientY }
  }, { passive: true })
  addEventListener('touchend', (event) => {
    if (!touchStart || event.changedTouches.length === 0) return
    const t = event.changedTouches[0]
    const dx = t.clientX - touchStart.x
    const dy = t.clientY - touchStart.y
    touchStart = null
    if (Math.abs(dx) >= 40 && Math.abs(dx) > Math.abs(dy) * 1.2) {
      swipedAt = Date.now()
      navigation.finish()
      show(at + (dx < 0 ? 1 : -1))
    }
  }, { passive: true })
  addEventListener('click', (event) => {
    if (Date.now() - swipedAt < 400) return
    navigation.finish()
    show(at + (event.clientX < innerWidth / 3 ? -1 : 1))
  })
  const fromAddress = () => show((parseInt(location.hash.slice(1), 10) || 1) - 1, true)
  addEventListener('hashchange', fromAddress)
  fit()
  fromAddress()
})()
`

/** The frames a page aligns down its height (LANG-023), in document order. */
const ALIGNED_FRAMES = '.slide .koma:is([data-tag="col"], [data-tag="main"])'

/**
 * Draws a copy of the pages, with the app's styles, and marks each column and body frame that
 * centres or ends its content as a flex column (`data-align`, fit.ts), so the file holds it as the
 * app draws it (LANG-023).
 */
function alignFrames(content: DocumentFragment, page: { width: number; height: number }) {
  const frames = [...content.querySelectorAll<HTMLElement>(ALIGNED_FRAMES)]
  if (!frames.length) return
  const host = document.createElement('div')
  host.inert = true
  host.setAttribute('aria-hidden', 'true')
  host.style.cssText = `position:fixed;left:-100000px;top:0;--page-width:${page.width}px;--page-height:${page.height}px;`
  host.append(content.cloneNode(true))
  document.body.append(host)
  try {
    markAlignedFrames(host)
    const drawn = [...host.querySelectorAll<HTMLElement>(ALIGNED_FRAMES)]
    for (const [index, frame] of frames.entries()) {
      const align = drawn[index]?.dataset.align
      if (align) frame.dataset.align = align
    }
  } finally {
    host.remove()
  }
}

/** What the line rules mark, found the same way in the output and in its drawn copy. */
const SHORT_LINES = '.slide :is(.slot, .koma, figcaption)'
const LAST_LINES = '.slide :is(.slot, .koma) :is(p, li)'

/**
 * Draws a copy of the pages, so the output breaks its lines as the app does (THM-001): a block
 * too narrow for phrase breaks is marked `data-short-lines`, and a paragraph that would end on
 * one or two characters takes the narrowing its copy took.
 */
function breakLines(content: DocumentFragment, page: { width: number; height: number }) {
  if (!content.querySelector('.slide:lang(ja)')) return
  const host = document.createElement('div')
  host.inert = true
  host.setAttribute('aria-hidden', 'true')
  host.style.cssText = `position:fixed;left:-100000px;top:0;--page-width:${page.width}px;--page-height:${page.height}px;`
  host.append(content.cloneNode(true))
  document.body.append(host)
  try {
    markShortLines(host)
    lengthenLastLines(host)
    const blocks = [...host.querySelectorAll<HTMLElement>(SHORT_LINES)]
    for (const [index, block] of [...content.querySelectorAll<HTMLElement>(SHORT_LINES)].entries())
      block.toggleAttribute('data-short-lines', !!blocks[index]?.hasAttribute('data-short-lines'))
    const paragraphs = [...host.querySelectorAll<HTMLElement>(LAST_LINES)]
    for (const [index, paragraph] of [
      ...content.querySelectorAll<HTMLElement>(LAST_LINES),
    ].entries()) {
      const drawn = paragraphs[index]
      if (!drawn?.hasAttribute('data-narrowed')) continue
      paragraph.setAttribute('data-narrowed', '')
      paragraph.style.setProperty('padding-inline', drawn.style.getPropertyValue('padding-inline'))
    }
  } finally {
    host.remove()
  }
}

/** What fitting sets, found the same way in the output and in its drawn copy. */
const FITTED = '.slide .slot, .slide .box.koma'
/** The shapes, whose text the copy places inside their outlines (shape-text.ts). */
const SHAPES = '.slide .koma.shape'
/** The picture boxes of figures side by side, which share one area (figure-row.ts). */
const FIGURE_MEDIA = '.slide .koma-figure-media'

/**
 * Draws a copy of the pages and fits their text as the app does (LYT-017), so the file holds
 * each box's padding, list gap and text size as the canvas, presenting and the PDF settle them: a box
 * that was fitted takes its copy's style and marks. Figures side by side take the picture area
 * their copy shares (LANG-004), measured once the copy's pictures are decoded.
 */
async function fitText(content: DocumentFragment, page: { width: number; height: number }) {
  const boxes = [...content.querySelectorAll<HTMLElement>(FITTED)]
  if (!content.querySelector('.slide')) return
  const host = document.createElement('div')
  host.inert = true
  host.setAttribute('aria-hidden', 'true')
  host.style.cssText = `position:fixed;left:-100000px;top:0;--page-width:${page.width}px;--page-height:${page.height}px;`
  host.append(content.cloneNode(true))
  document.body.append(host)
  try {
    // A picture's own size is known only once it is decoded, and the row's area depends on it.
    await Promise.all(
      [...host.querySelectorAll<HTMLImageElement>(`${FIGURE_MEDIA} > img[src]`)].map((img) =>
        // A document without decoding (jsdom) has no layout to measure either.
        typeof img.decode === 'function' ? img.decode().catch(() => undefined) : undefined,
      ),
    )
    fitSlots(host)
    keepFlowColumns(host, content)
    const drawn = [...host.querySelectorAll<HTMLElement>(FITTED)]
    for (const [index, box] of boxes.entries()) {
      const copy = drawn[index]
      if (!copy) continue
      const padding = copy.style.getPropertyValue(FIT_BLOCK_PADDING)
      if (padding) box.style.setProperty(FIT_BLOCK_PADDING, padding)
      if (copy.dataset.fit === undefined && copy.dataset.fitGap === undefined) continue
      box.setAttribute('style', copy.getAttribute('style') ?? '')
      if (copy.dataset.fit !== undefined) box.dataset.fit = copy.dataset.fit
      if (copy.dataset.fitGap !== undefined) box.dataset.fitGap = copy.dataset.fitGap
    }
    keepRoleColours(host, content)
    // A table filling its written height has its rows' heights as its copy shared them (TBL-010).
    keepFilledRows(host, content)
    // A shape's text sits in the rectangle inside its outline as its copy placed it (LANG-041).
    const shapes = [...host.querySelectorAll<HTMLElement>(SHAPES)]
    for (const [index, shape] of [...content.querySelectorAll<HTMLElement>(SHAPES)].entries()) {
      const copy = shapes[index]
      if (!copy) continue
      for (const name of SHAPE_PLACED) {
        const value = copy.style.getPropertyValue(name)
        if (value) shape.style.setProperty(name, value, copy.style.getPropertyPriority(name))
      }
      if (copy.dataset.shapeInset) shape.dataset.shapeInset = copy.dataset.shapeInset
    }
    // A label centres its glyphs as its copy measured them (RND-016).
    const glyphs = [...host.querySelectorAll<HTMLElement>(GLYPH_FRAMES)]
    for (const [index, frame] of [
      ...content.querySelectorAll<HTMLElement>(GLYPH_FRAMES),
    ].entries()) {
      const copy = glyphs[index]
      const shift = copy && glyphShiftOf(copy)
      if (shift !== undefined) setGlyphShift(frame, shift)
    }
    const areas = [...host.querySelectorAll<HTMLElement>(FIGURE_MEDIA)]
    for (const [index, media] of [
      ...content.querySelectorAll<HTMLElement>(FIGURE_MEDIA),
    ].entries()) {
      const area = areas[index]?.dataset.rowArea
      if (!area) continue
      media.dataset.rowArea = area
      media.style.height = area
    }
  } finally {
    host.remove()
  }
}
