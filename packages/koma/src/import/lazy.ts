/**
 * The importers described up front and loaded only when their file is read (tier 2, IO-010):
 * LaTeX Beamer (IO-017), Reveal.js and remark.js pages (IO-018) and PDF (IO-019). Each `detect`
 * reads only the probe; the reader, with its parser, loads with `import()` once it is chosen,
 * so neither KomaDocs' first page nor `koma`'s start pays for it.
 */
import type { ImportInput, ImportProbe, LazyImporter } from './importer'
import { ImportError, type ImportedDeck } from './ir'

type Described = Omit<LazyImporter, 'load'>
type Reader = (input: ImportInput) => ImportedDeck | Promise<ImportedDeck>

/**
 * An importer whose reader loads once it is chosen. A failure of the reader that is not already
 * a refusal becomes one, so a file that trips it is refused, never a crash (IO-020).
 */
function lazy(entry: Described, reader: () => Promise<Reader>): LazyImporter {
  return {
    ...entry,
    load: async () => {
      const read = await reader()
      return {
        ...entry,
        async read(input) {
          try {
            return await read(input)
          } catch (error) {
            if (error instanceof ImportError) throw error
            throw new ImportError('unreadable', `${input.name} cannot be read as ${entry.label}`)
          }
        },
      }
    },
  }
}

const BEAMER = /\\documentclass\s*(?:\[[^\]]*\])?\s*\{\s*beamer\s*\}/
const REMARK = /\bremark(?:-latest)?(?:\.min)?\.js\b|\bremark\.create\s*\(/
const REMARK_SOURCE = /<textarea\b[^>]*\bid\s*=\s*["']?source\b/i
const REVEAL =
  /\bclass\s*=\s*["'][^"']*\breveal\b|\breveal(?:\.min)?\.js\b|\bReveal\.initialize\s*\(/
const HTML_EXTENSIONS = ['.html', '.htm']

const text = (probe: ImportProbe, extensions: readonly string[]) =>
  extensions.includes(probe.extension) ? (probe.text() ?? '') : ''

const beamerImporter = lazy(
  {
    id: 'beamer',
    label: 'LaTeX Beamer',
    extensions: ['.tex'],
    mediaTypes: ['application/x-tex'],
    detect: (probe) => BEAMER.test(text(probe, ['.tex'])),
  },
  async () => (await import('./readers/beamer')).readBeamer,
)

const revealImporter = lazy(
  {
    id: 'reveal',
    label: 'Reveal.js',
    extensions: HTML_EXTENSIONS,
    mediaTypes: ['text/html'],
    detect: (probe) => REVEAL.test(text(probe, HTML_EXTENSIONS)),
  },
  async () => (await import('./readers/reveal')).readReveal,
)

const remarkImporter = lazy(
  {
    id: 'remark',
    label: 'remark',
    extensions: HTML_EXTENSIONS,
    mediaTypes: ['text/html'],
    // Its own script and Markdown source mark a remark page, above a Reveal.js one.
    priority: 1,
    detect(probe) {
      const page = text(probe, HTML_EXTENSIONS)
      return REMARK.test(page) && REMARK_SOURCE.test(page)
    },
  },
  async () => (await import('./readers/remark')).readRemark,
)

const pdfImporter = lazy(
  {
    id: 'pdf',
    label: 'PDF',
    extensions: ['.pdf'],
    mediaTypes: ['application/pdf'],
    // A text file that only begins like one, such as Markdown about PDF, is not a PDF.
    detect: (probe) =>
      probe.startsWith([0x25, 0x50, 0x44, 0x46, 0x2d]) &&
      (probe.extension === '.pdf' || probe.text() === undefined),
  },
  async () => (await import('./readers/pdf')).readPdf,
)

/** The tier-2 importers `koma` and KomaDocs describe up front. */
export const LAZY_IMPORTERS: readonly LazyImporter[] = [
  beamerImporter,
  revealImporter,
  remarkImporter,
  pdfImporter,
]
