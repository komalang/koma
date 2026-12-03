/**
 * `koma import` (CLI-004, CLI-017, CLI-019): another format's file read by its importer into the
 * shared form and written as Koma by the shared emitter (IO-010, IO-012), the same path KomaDocs'
 * Open takes: Markdown and the slide tools written in it (Marp, Slidev, Quarto), PowerPoint and
 * OpenDocument presentations, and the tier-2 formats whose reader loads only when such a file is
 * read: LaTeX Beamer, Reveal.js and remark pages, and PDF (CLI-020). A deck whose pictures the
 * import carries, or a PDF, which carries itself, is written as a `.komadoc`
 * package, which holds them under `assets/`; otherwise the output is a `.koma` source, or the
 * source printed.
 */
import { emitKoma } from '../../import/emit'
import { extensionOf, type ImporterEntry, probe } from '../../import/importer'
import { ImportError, type ImportedDeck } from '../../import/ir'
import { bundledImporters, type ImporterRegistry } from '../../import/registry'
import { slotInferenceFor } from '../../import/slot-planner'
import { readText } from '../../io/public/text-format'
import { type Env, Failure, readBytes, save, saveBytes } from './common'

export { detectMarkdownDialect } from '../../import/markdown'

const TEXT_EXTENSIONS = new Set(['.md', '.markdown', '.qmd', '.tex', '.html', '.htm'])

const isText = (entry: ImporterEntry) =>
  entry.extensions.some((extension) => TEXT_EXTENSIONS.has(extension))

// The binary formats are named by their label; the text formats all read UTF-8 text.
const kindOf = (entry: ImporterEntry) => (isText(entry) ? 'UTF-8 text file' : `${entry.label} file`)

interface Choice {
  /** The general importer the file's name points to. */
  readonly named: ImporterEntry
  /** The importer `--from` names; none when the file decides. */
  readonly entry?: ImporterEntry
  /** The Markdown flavour `--from` names (`gfm`). */
  readonly variant?: string
}

/**
 * What `--from` names: an importer by id (`marp`, `markdown`) or a Markdown flavour (`gfm`),
 * checked with `-o` before reading. Left out, the file decides (CLI-004).
 */
function chosen(
  importers: ImporterRegistry,
  env: Env,
  file: string,
  from: string | undefined,
  out: string | undefined,
): Choice {
  const named = importers.byName(file)
  if (!named) {
    const kinds = importers.entries.map(
      (entry) => `${entry.label} (${entry.extensions.join(', ')})`,
    )
    throw new Failure('usage', `koma import: input must be one of ${kinds.join(', ')}`)
  }
  let choice: Choice = { named }
  if (from !== undefined) {
    const byId = importers.get(from)
    const flavoured = importers.entries.find((entry) => entry.variants?.includes(from))
    if (byId) choice = { named, entry: byId }
    else if (flavoured) choice = { named, entry: flavoured, variant: from }
    else {
      const names = importers.entries.flatMap((entry) => [entry.id, ...(entry.variants ?? [])])
      throw new Failure('usage', `koma import: --from is ${names.join(', ')}`)
    }
    if (!choice.entry?.extensions.includes(extensionOf(file)))
      throw new Failure('usage', `koma import: ${choice.entry?.label} is not read from ${file}`)
  }
  if (out && !/\.koma(?:doc)?$/i.test(out))
    throw new Failure('usage', 'koma import: -o names a new .koma or .komadoc file')
  if (out && env.exists(out)) throw new Failure('exists', `koma import: ${out} is there already`)
  return choice
}

async function read(
  importers: ImporterRegistry,
  choice: Choice,
  input: { name: string; bytes: Uint8Array },
): Promise<ImportedDeck> {
  // The file must be what its name says: UTF-8 text for a text format, the archive or the PDF
  // for a binary one. `--from` then picks among the importers that read that extension; without
  // it, a text file no importer detects, such as a LaTeX article, is refused (CLI-020).
  const detected = importers.detect(input)
  const claimed = detected?.extensions.includes(extensionOf(input.name)) ? detected : undefined
  const valid = isText(choice.named) ? probe(input).text() !== undefined : !!claimed
  if (!valid) throw new Failure('io', `koma: ${input.name} is not a valid ${kindOf(choice.named)}`)
  const entry = choice.entry ?? claimed
  if (!entry)
    throw new Failure(
      'io',
      `koma: ${input.name} is not a file koma import reads as ${choice.named.label}`,
    )
  try {
    const variant = choice.variant ? { from: choice.variant } : {}
    return await importers.read(input, { importer: entry.id, ...variant })
  } catch (error) {
    if (!(error instanceof ImportError)) throw error
    if (error.reason === 'unsupported-typography')
      throw new Failure('incomplete', `koma import: ${error.message}`, { from: error.variant })
    const reason = error.reason === 'bad-option' ? 'usage' : 'io'
    throw new Failure(reason, `koma import: ${error.message}`)
  }
}

/** The source and its pictures as a new `.komadoc`, carrying its theme as `koma pack` does. */
async function packaged(source: string, assets: ReadonlyMap<string, Uint8Array>) {
  const { shareKomaDoc } = await import('../../io/public/komadoc-share')
  try {
    return await shareKomaDoc(
      { ...readText(source), syntax: 'koma' },
      [...assets].map(([path, bytes]) => ({ path, bytes })),
    )
  } catch (error) {
    throw new Failure('incomplete', `koma import: ${(error as Error).message}`)
  }
}

export async function importDocument(
  env: Env,
  file: string,
  from: string | undefined,
  out: string | undefined,
  json: boolean,
): Promise<number> {
  const importers = bundledImporters()
  const choice = chosen(importers, env, file, from, out)
  const deck = await read(importers, choice, { name: file, bytes: readBytes(env, file) })
  // Presentations' placeholders become a layout and its slots (IO-021); text formats flow.
  const { source, assets, warnings } = emitKoma(deck, { inferSlots: slotInferenceFor(deck) })
  const pack = !!out && /\.komadoc$/i.test(out)
  // A .koma names its pictures beside it; only a package carries them.
  if (assets.size > 0 && !pack)
    throw new Failure(
      'usage',
      `koma import: ${file} carries ${assets.size} picture(s); name a new .komadoc with -o to keep them`,
    )
  for (const { page, kind, summary } of warnings)
    env.stderr(`${file}${page ? `: page ${page}` : ''}: warning: ${kind}: ${summary}\n`)
  // JSON `from` names the slide tool or the flavour a text format was read as (CLI-019).
  const variant = deck.format.variant ?? (isText(choice.named) ? deck.format.id : undefined)
  if (out && pack) saveBytes(env, out, await packaged(source, assets), true)
  else if (out) save(env, out, source, true)
  if (json) {
    const result = out ? { file, from: variant, out } : { file, from: variant, source }
    env.stdout(`${JSON.stringify(result)}\n`)
  } else if (!out) env.stdout(source)
  return 0
}
