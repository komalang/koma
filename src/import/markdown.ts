/**
 * Markdown, the first bundled importer (IO-010, CLI-004). Markdown is already almost Koma, so its
 * reader translates the text in place, keeping every byte it can, and hands the emitter one raw
 * Koma block: the result is the same text `koma import` wrote before the import layer existed.
 * The translation, which needs the CommonMark reader, loads only when a file is read.
 */
import { decodeText, type KomaImporter } from './importer'
import { ImportError, type ImportWarning } from './ir'
import { importWarning } from './warnings'

export type MarkdownDialect = 'commonmark' | 'gfm' | 'pandoc'

export const MARKDOWN_DIALECTS: readonly MarkdownDialect[] = ['gfm', 'commonmark', 'pandoc']

/**
 * The Markdown flavour a file is written in, when `--from` does not say (CLI-004): Pandoc for
 * its attribute spans (`[text]{.underline}`), GitHub's for a table, strikethrough or a task
 * list, CommonMark otherwise.
 */
export function detectMarkdownDialect(source: string): MarkdownDialect {
  if (/\]\{[.#][^}\n]*\}/.test(source)) return 'pandoc'
  if (/^\s*\|?\s*:?-{3,}:?\s*(?:\|\s*:?-{3,}:?\s*)+\|?\s*$/m.test(source)) return 'gfm'
  if (/~~[^~\n]+~~/.test(source) || /^\s*[-*+]\s+\[[ xX]\]\s/m.test(source)) return 'gfm'
  return 'commonmark'
}

/** Each picture the text links to: its path is kept, the file is not carried (IO-012). */
function linkedImages(source: string): ImportWarning[] {
  return [...source.matchAll(/!\[[^\]]*\]\(([^)]+)\)/g)].map((match) =>
    importWarning('picture-linked', { path: match[1] ?? '' }),
  )
}

export const markdownImporter: KomaImporter = {
  id: 'markdown',
  label: 'Markdown',
  extensions: ['.md', '.markdown'],
  mediaTypes: ['text/markdown'],
  variants: MARKDOWN_DIALECTS,
  // Plain Markdown is what a more particular Markdown format (Marp, Slidev) is written in.
  priority: -1,
  detect: (probe) =>
    markdownImporter.extensions.includes(probe.extension) && probe.text() !== undefined,
  async read(input, options) {
    const raw = decodeText(input.bytes)
    if (raw === undefined)
      throw new ImportError('unreadable', `${input.name} is not a valid UTF-8 Markdown text file`)
    const dialect = (options?.from as MarkdownDialect | undefined) ?? detectMarkdownDialect(raw)
    const { importMarkdownMarks } = await import('../core/notes/external-markdown-marks')
    const source = importMarkdownMarks(raw, dialect)
    if (source === undefined)
      throw new ImportError(
        'unsupported-typography',
        'the requested typography has no equivalent in Koma',
        dialect,
      )
    return {
      format: { id: 'markdown', variant: dialect },
      metadata: {},
      slides: [{ elements: [{ kind: 'koma', source }] }],
      assets: [],
      warnings: linkedImages(raw),
    }
  },
}
