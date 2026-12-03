/**
 * The slide tools' Markdown importers, bundled (tier 1, IO-016): Marp, Slidev and Quarto's
 * Reveal.js. Each claims a file its frontmatter or directives mark as its own, above plain
 * Markdown; its reader loads only when such a file is read.
 */
import type { KomaImporter } from '../importer'
import { detectSlideFormat, type SlideFormat } from './detect'

const TEXT_EXTENSIONS = ['.md', '.markdown', '.qmd']

function slideImporter(id: SlideFormat, label: string, extensions: string[]): KomaImporter {
  return {
    id,
    label,
    extensions,
    mediaTypes: ['text/markdown'],
    // Written inside Markdown, so tried before it (IO-010).
    priority: 1,
    detect(probe) {
      if (!TEXT_EXTENSIONS.includes(probe.extension)) return false
      const text = probe.text()
      return text !== undefined && detectSlideFormat(text, probe.extension) === id
    },
    async read(input) {
      const { readSlides } = await import('./read')
      return readSlides(input, id)
    },
  }
}

export const marpImporter = slideImporter('marp', 'Marp', ['.md', '.markdown'])
export const slidevImporter = slideImporter('slidev', 'Slidev', ['.md', '.markdown'])
export const quartoImporter = slideImporter('quarto', 'Quarto', ['.qmd', '.md', '.markdown'])
