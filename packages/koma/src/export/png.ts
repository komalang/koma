import type { Document } from '../core/model/deck'
import type { AnimationPlan } from '../render/motion/animation-isolation'
import { drawnSteps, revealBoxes, revealCode, revealed } from '../render/motion/step-reveal'
import { exportFileStem } from './files'
import { prepareHtmlSnapshot } from './html'
import type { ExportProgress } from './progress'

const DEFAULT_PNG_SCALE = 2

/**
 * Default filename for a single exported page PNG (SLD-010, EXP-003):
 * `<stem>-p03.png` using the same file/folder/title role-separation rules as PDF/PPTX/HTML.
 */
export function exportPagePngName(
  deckTitle: string | undefined,
  fileName: string | undefined,
  pageNumber: number,
  options: {
    location?: string | undefined
    folderName?: string | undefined
    fallback?: string
  } = {},
): string {
  const stem = exportFileStem(deckTitle, fileName, options)
  const num = Math.max(1, Math.floor(Number.isFinite(pageNumber) ? pageNumber : 1))
  return `${stem}-p${String(num).padStart(2, '0')}.png`
}

/**
 * Saves a PNG `Blob` via the File System Access API save dialog when available,
 * falling back to `download(name, blob)` on browsers without `showSaveFilePicker`.
 */
interface SaveFilePickerWindow extends Window {
  showSaveFilePicker?: (options?: {
    suggestedName?: string
    types?: { description?: string; accept: Record<string, string[]> }[]
  }) => Promise<FileSystemFileHandle>
}

export async function savePngBlob(
  name: string,
  blob: Blob,
  download: (name: string, content: Blob) => void,
): Promise<void> {
  const win = window as SaveFilePickerWindow
  if (typeof win.showSaveFilePicker === 'function') {
    try {
      const handle = await win.showSaveFilePicker({
        suggestedName: name,
        types: [{ description: 'PNG Image', accept: { 'image/png': ['.png'] } }],
      })
      const writable = await handle.createWritable()
      await writable.write(blob)
      await writable.close()
      return
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') return
    }
  }
  download(name, blob)
}

/**
 * A still keeps a build not reached yet in its place, unseen, and shows each one reached as it
 * stands once it has come in: an entrance or transition of its own would otherwise be caught at
 * its first frame (FMT-016, EXP-011).
 */
const STILL_STEPS_CSS =
  '.slide .step-hidden{visibility:hidden!important;}' +
  '.slide [data-step]:not(.step-hidden){animation:none!important;transition:none!important;}'

/**
 * The prepared slide at a build `stage` (FMT-016, CODE-004): boxes with a later step hidden and
 * each stepped code block at its emphasis, counted as presenting counts them. Without a stage,
 * the slide as it is drawn. The prepared content itself is left as it is, for the next stage.
 */
export function stagedPage(content: DocumentFragment, stage?: number): DocumentFragment {
  const page = content.cloneNode(true) as DocumentFragment
  const section = page.querySelector('.slide')
  if (stage === undefined || !section) return page
  const { upTo, code } = revealed(drawnSteps(section), stage)
  revealBoxes(section, upTo)
  revealCode(section, code)
  return page
}

/**
 * Serializes a single prepared slide and its self-contained CSS (including inlined fonts,
 * formulas, and data-URL images) into an SVG `<foreignObject>` document string. It takes the
 * content it is given, as `stagedPage` returns it.
 */
export function buildPageSvg(options: {
  content: DocumentFragment
  css: string
  theme: string | undefined
  width: number
  height: number
}): string {
  const wrapper = document.createElement('div')
  wrapper.setAttribute('xmlns', 'http://www.w3.org/1999/xhtml')
  if (options.theme) wrapper.setAttribute('data-deck-theme', options.theme)
  wrapper.setAttribute(
    'style',
    `margin:0;padding:0;width:${options.width}px;height:${options.height}px;overflow:hidden;--page-width:${options.width}px;--page-height:${options.height}px;`,
  )
  const style = document.createElement('style')
  style.textContent = `${options.css}\n.slide{margin:0;width:${options.width}px;height:${options.height}px;}\n${STILL_STEPS_CSS}`
  wrapper.append(style)
  wrapper.append(options.content)
  // WebKit draws a picture in an SVG image only once it is decoded, and decodes it later unless
  // it is asked to at once: the page would be drawn without it (EXP-003).
  for (const img of wrapper.querySelectorAll('img')) {
    img.setAttribute('decoding', 'sync')
    img.setAttribute('loading', 'eager')
  }
  const serialized = new XMLSerializer().serializeToString(wrapper)
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="${options.width}" height="${options.height}" viewBox="0 0 ${options.width} ${options.height}">` +
    `<foreignObject x="0" y="0" width="${options.width}" height="${options.height}">` +
    `${serialized}` +
    '</foreignObject></svg>'
  )
}

export interface PagePngOptions {
  base?: string | undefined
  images?: ReadonlyMap<string, string> | undefined
  tables?: import('../render/context').RenderContext['tables']
  mathRenderer?: import('../render/context').RenderContext['mathRenderer']
  signal?: AbortSignal | undefined
  animationContext?: AnimationPlan | undefined
  progress?: ExportProgress | undefined
  scale?: number | undefined
  /** Draws the page reduced to fit in this box instead, as for a package cover (KDOC-013). */
  fit?: { width: number; height: number } | undefined
}

/** The longest a frame is waited for: a page in the background is not given frames. */
const FRAME_WAIT_MS = 100

/** Resolves after the next frame is drawn, or soon without one (a hidden page, jsdom). */
function nextFrame(): Promise<void> {
  return new Promise((resolve) => {
    const timer = setTimeout(resolve, FRAME_WAIT_MS)
    if (typeof requestAnimationFrame !== 'function') return
    requestAnimationFrame(() => {
      clearTimeout(timer)
      resolve()
    })
  })
}

/** Two frames: one to start decoding what the first drawing asked for, one to finish it. */
async function settled() {
  await nextFrame()
  await nextFrame()
}

async function rasterize(
  svg: string,
  snapshot: { width: number; height: number },
  options: PagePngOptions,
) {
  const scale = options.fit
    ? Math.min(1, options.fit.width / snapshot.width, options.fit.height / snapshot.height)
    : Math.max(1, options.scale ?? DEFAULT_PNG_SCALE)
  // A cover is never rounded past its box.
  const round = options.fit ? Math.floor : Math.round
  const width = Math.max(1, round(snapshot.width * scale))
  const height = Math.max(1, round(snapshot.height * scale))
  const img = new Image()
  img.decoding = 'sync'
  const svgUrl = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`
  await new Promise<void>((resolve, reject) => {
    img.onload = () => resolve()
    img.onerror = () => reject(new Error('Could not rasterize page SVG into PNG'))
    img.src = svgUrl
  })
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('Canvas 2D context is unavailable')
  await img.decode?.().catch(() => undefined)
  ctx.scale(scale, scale)
  // WebKit starts decoding the pictures and CSS images inside the page's SVG only when it is
  // first drawn, and draws them blank until then: the page is drawn once, given time to decode
  // them, and drawn again on a clear canvas (EXP-003).
  ctx.drawImage(img, 0, 0, snapshot.width, snapshot.height)
  await settled()
  ctx.save()
  ctx.setTransform(1, 0, 0, 1, 0, 0)
  ctx.clearRect(0, 0, canvas.width, canvas.height)
  ctx.restore()
  ctx.drawImage(img, 0, 0, snapshot.width, snapshot.height)
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'))
  if (!blob) throw new Error('Could not encode page image as PNG')
  return blob
}

/**
 * Renders a page of `deck` at each build stage asked for, in order, into PNG `Blob`s (EXP-011).
 * The page is prepared once; each stage only changes which builds it shows. A stage left
 * undefined draws the page as it is drawn, as `buildPagePng` does.
 */
export async function* buildPageStagePngs(
  deck: Document,
  slideIndex: number,
  stages: readonly (number | undefined)[],
  options: PagePngOptions = {},
): AsyncGenerator<Blob, void, undefined> {
  const slide = deck.slides[slideIndex]
  if (!slide) throw new Error(`Slide ${slideIndex + 1} is out of range`)
  // The page keeps its own number: it is part of the page's model, not counted here (SLD-008).
  const singleDeck: Document = { ...deck, slides: [slide] }
  const snapshot = await prepareHtmlSnapshot(singleDeck, {
    ...options,
    hideAfterFirst: false,
  })
  for (const stage of stages) {
    options.signal?.throwIfAborted()
    yield await rasterize(
      buildPageSvg({ ...snapshot, content: stagedPage(snapshot.content, stage) }),
      snapshot,
      options,
    )
  }
}

/**
 * Renders a single page of `deck` at 2x (Retina) resolution into a PNG `Blob` (EXP-003).
 * Uses `prepareHtmlSnapshot` so theme styles, fonts, formulas, figures, and tables match
 * the live canvas and standalone HTML output with zero external network fetches.
 */
export async function buildPagePng(
  deck: Document,
  slideIndex: number,
  options: PagePngOptions = {},
): Promise<Blob> {
  for await (const blob of buildPageStagePngs(deck, slideIndex, [undefined], options)) return blob
  throw new Error('Could not encode page image as PNG')
}

/**
 * Writes a PNG image `Blob` (or `Promise<Blob>`) to the system clipboard via the Async Clipboard API.
 * Passing a `Promise<Blob>` allows callers to invoke `navigator.clipboard.write(...)` synchronously
 * inside a user click gesture so Safari and macOS WKWebView do not expire transient activation
 * (`NotAllowedError`) while rasterizing the page.
 * Throws a clear error when the browser or WebView does not support image clipboard writes.
 */
export function copyPngToClipboard(
  blob: Blob | Promise<Blob>,
  unsupportedMessage: string,
): Promise<void> {
  const clipboard = typeof navigator !== 'undefined' ? navigator.clipboard : undefined
  const Item = typeof ClipboardItem !== 'undefined' ? ClipboardItem : undefined
  if (!clipboard || typeof clipboard.write !== 'function' || !Item) {
    return Promise.reject(new Error(unsupportedMessage))
  }
  return clipboard.write([new Item({ 'image/png': blob })])
}
