/**
 * `<koma-editor>` (EMB-001): Koma text to edit, coloured as the app's source pane colours it,
 * with what `koma check` finds said briefly below and, once it is changed, a button that brings
 * the sample back. With `hint`, a line below says that the text can be edited.
 * The text is typed into a plain text area over its coloured copy, so the browser's own editing,
 * undo and assistive technology apply. It says `koma-change` with the text after typing pauses.
 */

import { highlightKoma } from '../render/koma/koma-syntax'
import { diagnose } from './diagnostics'
import { embedSheet } from './sheet'
import { localeOf, sourceOf } from './source'
import { translateEmbed as translate } from './words'

/** How long typing pauses before the text is checked and drawn again. */
const SETTLE_MS = 300
/** How many findings are listed before the rest are counted. */
const SHOWN = 3
let nextEditorId = 1

export class KomaEditor extends HTMLElement {
  #original = ''
  #textarea!: HTMLTextAreaElement
  #code!: HTMLElement
  #list!: HTMLUListElement
  #timer = 0
  #ready: Promise<void> | undefined

  get value(): string {
    return this.#textarea?.value ?? this.#original
  }

  set value(text: string) {
    this.#ready?.then(() => {
      this.#textarea.value = text
      this.#paint()
      this.#settle(0)
    })
  }

  /** The text the sample started as. */
  get original(): string {
    return this.#original
  }

  connectedCallback() {
    if (this.shadowRoot) return
    const root = this.attachShadow({ mode: 'open' })
    root.adoptedStyleSheets = [embedSheet()]
    const locale = localeOf(this)
    const label = this.getAttribute('label')
    const wrap = this.hasAttribute('wrap-source') ? 'soft' : 'off'
    const hint = this.hasAttribute('hint')
    const textareaId = `koma-embed-source-${nextEditorId++}`
    root.innerHTML = `${
      label === null ? '' : `<p class="label" part="label"></p>`
    }<div class="field" part="field"><div class="layer"><pre class="highlight" aria-hidden="true"><code></code></pre><textarea id="${textareaId}" name="source" spellcheck="false" autocapitalize="off" autocomplete="off" wrap="${wrap}"></textarea></div></div><div class="bar"><div class="said">${
      hint ? '<p class="hint" part="hint"></p>' : ''
    }<ul class="diagnostics" aria-live="polite"></ul></div><button type="button" class="reset" hidden></button></div>`
    if (label !== null) (root.querySelector('.label') as HTMLElement).innerHTML = label
    if (hint)
      (root.querySelector('.hint') as HTMLElement).textContent = translate(locale, 'embedEditHint')
    this.#textarea = root.querySelector('textarea') as HTMLTextAreaElement
    this.#code = root.querySelector('.highlight code') as HTMLElement
    this.#list = root.querySelector('.diagnostics') as HTMLUListElement
    this.#textarea.setAttribute('aria-label', translate(locale, 'embedEditorLabel'))
    const reset = root.querySelector('.reset') as HTMLButtonElement
    reset.textContent = translate(locale, 'embedReset')
    reset.title = translate(locale, 'embedResetHint')
    reset.addEventListener('click', () => {
      this.#textarea.value = this.#original
      this.#paint()
      this.#settle(0)
      this.#textarea.focus()
    })
    this.#textarea.addEventListener('input', () => {
      this.#paint()
      this.#settle(SETTLE_MS)
    })
    this.#ready = sourceOf(this).then((text) => {
      this.#original = text
      this.#textarea.value = text
      this.#paint()
      this.#check()
    })
  }

  /** Colour the text as it is now. A trailing newline keeps the last line's height. */
  #paint() {
    this.#code.innerHTML = `${highlightKoma(this.#textarea.value)}\n`
    this.#syncReset()
  }

  #syncReset() {
    const reset = this.shadowRoot?.querySelector('.reset') as HTMLButtonElement | null
    // Shown once the text differs from the sample, as the way back to it.
    if (reset) reset.hidden = this.#textarea.value === this.#original
  }

  #settle(delay: number) {
    clearTimeout(this.#timer)
    this.#timer = window.setTimeout(() => {
      this.#check()
      this.dispatchEvent(
        new CustomEvent('koma-change', {
          detail: { text: this.#textarea.value },
          bubbles: true,
          composed: true,
        }),
      )
    }, delay)
  }

  #check() {
    const locale = localeOf(this)
    const found = diagnose(this.#textarea.value, locale)
    this.#list.replaceChildren(
      ...(found.length
        ? [
            ...found.slice(0, SHOWN).map(({ level, text }) => {
              const item = document.createElement('li')
              item.dataset.level = level
              item.textContent = text
              return item
            }),
            ...(found.length > SHOWN
              ? [
                  Object.assign(document.createElement('li'), {
                    textContent: translate(locale, 'embedMoreProblems', {
                      count: found.length - SHOWN,
                    }),
                  }),
                ]
              : []),
          ]
        : []),
    )
    this.#syncReset()
  }
}
