/**
 * Defines the try-it embeds (EMB-001). A page with none of them never loads this; the loader
 * imports it once one is on screen or touched.
 */
import { KomaEditor } from './editor'
import { KomaPlayground } from './playground'
import { KomaPreview } from './preview'

const ELEMENTS = {
  'koma-editor': KomaEditor,
  'koma-preview': KomaPreview,
  'koma-playground': KomaPlayground,
} as const

for (const [name, element] of Object.entries(ELEMENTS))
  if (!customElements.get(name)) customElements.define(name, element)

declare global {
  interface HTMLElementTagNameMap {
    'koma-editor': KomaEditor
    'koma-preview': KomaPreview
    'koma-playground': KomaPlayground
  }
}
