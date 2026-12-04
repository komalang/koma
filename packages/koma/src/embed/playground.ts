/**
 * `<koma-playground>` (EMB-001): a `<koma-editor>` and a `<koma-preview>` side by side, stacked on
 * a narrow screen; the output comes first and updates once typing pauses. Its text
 * is `src`, a `<script type="text/koma">` child or a `<pre>` child; its `<img>` children are the
 * pictures drawn when the page was built, shown until something new needs drawing.
 */

import { escapeHtml } from '../render/html'
import type { KomaEditor } from './editor'
import type { KomaPreview } from './preview'
import { embedSheet } from './sheet'
import { localeOf, sourceOf } from './source'
import { translateEmbed as translate } from './words'

export class KomaPlayground extends HTMLElement {
  editor: KomaEditor | undefined
  preview: KomaPreview | undefined
  /** Resolves once the parts are shown. */
  ready: Promise<void> = Promise.resolve()

  connectedCallback() {
    if (this.shadowRoot) return
    const root = this.attachShadow({ mode: 'open' })
    root.adoptedStyleSheets = [embedSheet()]
    const locale = localeOf(this)
    const file = this.getAttribute('file') ?? this.getAttribute('src')?.split('/').pop()
    const sourceLabel = `${escapeHtml(translate(locale, 'embedSource'))}${
      file ? ` · <code>${escapeHtml(file)}</code>` : ''
    }`
    const [command, ...rest] = translate(locale, 'embedOutput').split(/(koma export)/)
    const outputLabel = [command, ...rest]
      .map((part) => (part === 'koma export' ? `<code>${part}</code>` : escapeHtml(part ?? '')))
      .join('')
    const editor = document.createElement('koma-editor') as KomaEditor
    const preview = document.createElement('koma-preview') as KomaPreview
    // Bare, as on a first visitor's pages: no labels or file name, and a line saying it can be edited.
    if (this.hasAttribute('bare')) editor.setAttribute('hint', '')
    else {
      editor.setAttribute('label', sourceLabel)
      preview.setAttribute('label', outputLabel)
    }
    for (const name of ['lang', 'appearance', 'base'])
      for (const element of [editor, preview]) {
        const value = this.getAttribute(name)
        if (value !== null) element.setAttribute(name, value)
      }
    if (this.hasAttribute('hide-single-page-pager'))
      preview.setAttribute('hide-single-page-pager', '')
    if (this.hasAttribute('wrap-source')) editor.setAttribute('wrap-source', '')
    const done = sourceOf(this).then((text) => {
      // Each part reads its text from a child of its own, so the playground hands them one.
      const script = document.createElement('script')
      script.type = 'text/koma'
      script.textContent = text
      editor.append(script)
      for (const image of this.querySelectorAll('img')) preview.append(image.cloneNode())
      preview.source(text)
      const layout = document.createElement('div')
      layout.className = 'playground'
      // The Playground page reads source first: on the left when wide, still below when narrow.
      if (this.hasAttribute('source-first')) layout.classList.add('source-first')
      layout.setAttribute('part', 'playground')
      layout.append(preview, editor)
      root.append(layout)
    })
    this.editor = editor
    this.preview = preview
    this.ready = done
    editor.addEventListener('koma-change', (event) => {
      preview.text = (event as CustomEvent<{ text: string }>).detail.text
    })
  }
}
