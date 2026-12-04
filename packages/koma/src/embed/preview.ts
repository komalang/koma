/**
 * `<koma-preview>` (EMB-001): the pages `koma export` draws from Koma text, one at a time, with
 * Previous and Next and "1 / n". It first shows the pictures drawn when the site was built (its
 * `<img>` children); the frame that draws live is loaded only when the reader turns to a page not
 * drawn yet, or the text changes, so a page that is only looked at loads nothing more.
 */

import { isImmediatePageKey } from '../render/motion/page-motion'
import {
  type DrawRequest,
  type FromFrame,
  frameAddress,
  isMessage,
  type ToFrame,
  targetOf,
} from './protocol'
import { embedSheet } from './sheet'
import { localeOf, outline, sourceOf } from './source'
import { translateEmbed as translate } from './words'

/**
 * The frame's page, next to the embed's own module, wherever that is served from: the page's own
 * site, or another origin that hosts the package (EMB-003).
 */
const here = import.meta.url
const FRAME_URL = new URL('frame.html', here).href
const FRAME_ORIGIN = new URL(FRAME_URL).origin

interface Picture {
  src: string
  alt: string
}

let nextId = 1

export class KomaPreview extends HTMLElement {
  #text = ''
  #changed = false
  #page = 0
  #pages = 1
  #pictures: Picture[] = []
  #frame: HTMLIFrameElement | undefined
  #frameReady: Promise<void> | undefined
  #drawn = -1
  #pending = 0
  #stage!: HTMLElement
  #image!: HTMLImageElement
  #count!: HTMLElement
  #pager!: HTMLElement
  #status!: HTMLElement
  #previous!: HTMLButtonElement
  #next!: HTMLButtonElement
  /** When the reader first asked for something the pictures do not have, for measuring. */
  touchedAt: number | undefined
  /** When the frame first showed a drawing, for measuring. */
  firstDrawAt: number | undefined

  get page(): number {
    return this.#page
  }

  get pageCount(): number {
    return this.#pages
  }

  /** The text drawn; setting it draws it live. */
  get text(): string {
    return this.#text
  }

  set text(value: string) {
    if (value === this.#text) return
    this.#text = value
    this.#changed = true
    this.#outline()
    this.#draw()
  }

  /** The text the pictures were drawn from; nothing is drawn for it. */
  source(text: string) {
    this.#text = text
    if (this.shadowRoot) this.#warmMotion(this.#outline())
  }

  connectedCallback() {
    if (this.shadowRoot) return
    this.#pictures = [...this.querySelectorAll('img')].map((image) => ({
      src: image.currentSrc || image.src,
      alt: image.alt,
    }))
    const root = this.attachShadow({ mode: 'open' })
    root.adoptedStyleSheets = [embedSheet()]
    const locale = localeOf(this)
    const label = this.getAttribute('label')
    root.innerHTML = `${
      label === null ? '' : '<p class="label" part="label"></p>'
    }<div class="stage" part="stage" tabindex="0" role="group"><img alt="" decoding="async"><p class="status" hidden></p></div><div class="pager"><button type="button" class="previous">‹</button><span class="count" aria-live="polite"></span><button type="button" class="next">›</button></div>`
    if (label !== null) (root.querySelector('.label') as HTMLElement).innerHTML = label
    this.#stage = root.querySelector('.stage') as HTMLElement
    this.#image = root.querySelector('img') as HTMLImageElement
    this.#count = root.querySelector('.count') as HTMLElement
    this.#pager = root.querySelector('.pager') as HTMLElement
    this.#status = root.querySelector('.status') as HTMLElement
    this.#previous = root.querySelector('.previous') as HTMLButtonElement
    this.#next = root.querySelector('.next') as HTMLButtonElement
    this.#stage.setAttribute('aria-label', translate(locale, 'embedPreviewLabel'))
    this.#previous.setAttribute('aria-label', translate(locale, 'embedPrevious'))
    this.#next.setAttribute('aria-label', translate(locale, 'embedNext'))
    this.#previous.title = translate(locale, 'embedPrevious')
    this.#next.title = translate(locale, 'embedNext')
    this.#status.textContent = translate(locale, 'embedDrawing')
    this.#previous.addEventListener('click', () => this.go(this.#page - 1))
    this.#next.addEventListener('click', () => this.go(this.#page + 1))
    this.#stage.addEventListener('keydown', (event) => {
      const to =
        event.key === 'ArrowLeft' || event.key === 'PageUp'
          ? this.#page - 1
          : event.key === 'ArrowRight' || event.key === 'PageDown'
            ? this.#page + 1
            : event.key === 'Home'
              ? 0
              : event.key === 'End'
                ? this.#pages - 1
                : undefined
      if (to === undefined) return
      event.preventDefault()
      this.go(to, isImmediatePageKey(event.key))
    })
    this.#warmMotion(this.#outline())
    this.#show()
    // Text with no picture of its first page, such as the Playground's (EMB-002), is drawn at once.
    if (this.#text && !this.#pictures[this.#page]) void this.#draw()
    else if (!this.#text)
      void sourceOf(this)
        .then((text) => {
          if (this.#text) return
          this.#text = text
          this.#warmMotion(this.#outline())
          if (text && !this.#pictures[this.#page]) void this.#draw()
        })
        .catch(() => {})
  }

  /** Turn to a page, from 0; one not drawn yet is drawn live. */
  go(page: number, instant = false) {
    const to = Math.max(0, Math.min(page, this.#pages - 1))
    if (to === this.#page) return
    this.#page = to
    if (this.#frame && this.#drawn >= 0)
      this.#post({ type: 'koma-page', page: to, ...(instant ? { instant: true } : {}) })
    else if (!this.#pictures[to]) this.#draw()
    this.#show()
  }

  #outline() {
    if (!this.#text) return
    const { pages: count, ratio, motion } = outline(this.#text)
    this.#pages = count
    this.#page = Math.min(this.#page, count - 1)
    this.style.setProperty('--koma-page-ratio', String(ratio))
    this.#show()
    return motion
  }

  #warmMotion(motion: true | undefined) {
    // Only authored turns require the drawing frame before the first page turn.
    if (motion && this.#drawn < 0 && !this.#pending) void this.#draw()
  }

  #show() {
    const live = this.#frame !== undefined && this.#drawn >= 0
    const picture = this.#pictures[this.#page]
    this.#image.hidden = live || !picture
    if (!live && picture) {
      if (this.#image.getAttribute('src') !== picture.src) this.#image.src = picture.src
      this.#image.alt = picture.alt
    }
    if (this.#frame) this.#frame.hidden = !live
    this.#status.hidden = !(this.#pending && (!live || this.#changed)) && !(!live && !picture)
    this.#count.textContent = translate(localeOf(this), 'embedPageOf', {
      page: this.#page + 1,
      pages: this.#pages,
    })
    this.#pager.hidden = this.hasAttribute('hide-single-page-pager') && this.#pages === 1
    this.#previous.disabled = this.#page === 0
    this.#next.disabled = this.#page >= this.#pages - 1
  }

  #post(message: ToFrame) {
    this.#frame?.contentWindow?.postMessage(message, targetOf(FRAME_ORIGIN))
  }

  /** The frame that draws live, made once, on the first need. */
  #load(): Promise<void> {
    if (this.#frameReady) return this.#frameReady
    this.touchedAt ??= performance.now()
    const frame = document.createElement('iframe')
    frame.title = translate(localeOf(this), 'embedPreviewLabel')
    frame.hidden = true
    frame.tabIndex = -1
    this.#frame = frame
    this.#frameReady = new Promise((ready) => {
      addEventListener('message', (event: MessageEvent) => {
        if (event.source !== frame.contentWindow || event.origin !== FRAME_ORIGIN) return
        if (!isMessage(event.data)) return
        const message = event.data as FromFrame
        if (message.type === 'koma-ready') ready()
        else this.#received(message)
      })
    })
    frame.src = frameAddress(FRAME_URL, location.origin)
    this.#stage.prepend(frame)
    return this.#frameReady
  }

  #received(message: FromFrame) {
    if (message.type === 'koma-ready' || message.id !== this.#pending) return
    this.#pending = 0
    if (message.type === 'koma-failed') {
      this.#status.textContent = translate(localeOf(this), 'embedDrawFailed', {
        detail: message.detail,
      })
      this.#status.hidden = false
      return
    }
    this.firstDrawAt ??= performance.now()
    this.#drawn = message.id
    this.#changed = false
    this.#pages = message.pages
    this.style.setProperty('--koma-page-ratio', String(message.width / message.height))
    this.#page = Math.min(this.#page, message.pages - 1)
    this.#status.textContent = translate(localeOf(this), 'embedDrawing')
    this.#post({ type: 'koma-page', page: this.#page, instant: true })
    this.#show()
    this.dispatchEvent(new CustomEvent('koma-drawn', { detail: { pages: message.pages } }))
  }

  async #draw() {
    this.touchedAt ??= performance.now()
    const id = nextId++
    this.#pending = id
    this.#show()
    await this.#load()
    if (id !== this.#pending) return
    const request: DrawRequest = {
      type: 'koma-draw',
      id,
      text: this.#text || (await sourceOf(this)),
      base: new URL(this.getAttribute('base') ?? './', document.baseURI).href,
      page: this.#page,
    }
    this.#post(request)
  }
}
