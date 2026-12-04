/**
 * Which importer takes a file (IO-010), shared by `koma import` and KomaDocs' Open. Bundled
 * importers (tier 1) and optional ones registered at run time (tier 2, `LazyImporter`) are found,
 * detected and read the same way; a tier-2 reader loads with `import()` only once it is chosen,
 * so neither weighs on the first page or on `koma`'s start.
 */
import {
  extensionOf,
  type ImporterEntry,
  type ImportInput,
  type ImportOptions,
  isLazy,
  type KomaImporter,
  probe,
} from './importer'
import { ImportError, type ImportedDeck } from './ir'
import { LAZY_IMPORTERS } from './lazy'
import { markdownImporter } from './markdown'
import { odpImporter, pptxImporter } from './office'
import { marpImporter, quartoImporter, slidevImporter } from './slides/importers'

/** The importers `koma` and KomaDocs carry (tier 1). */
export const BUNDLED_IMPORTERS: readonly ImporterEntry[] = [
  markdownImporter,
  marpImporter,
  slidevImporter,
  quartoImporter,
  pptxImporter,
  odpImporter,
]

export interface ReadOptions extends ImportOptions {
  /** The importer to use, by id, instead of detecting one. */
  readonly importer?: string
}

export class ImporterRegistry {
  readonly #entries: ImporterEntry[] = []
  readonly #loaded = new Map<string, Promise<KomaImporter>>()

  constructor(entries: readonly ImporterEntry[] = BUNDLED_IMPORTERS) {
    for (const entry of entries) this.register(entry)
  }

  /** Adds an importer; an id already taken is refused rather than replaced. */
  register(entry: ImporterEntry): void {
    if (this.#entries.some((known) => known.id === entry.id))
      throw Error(`An importer named ${entry.id} is registered already`)
    this.#entries.push(entry)
  }

  /** Every importer, highest priority first, then in the order registered. */
  get entries(): readonly ImporterEntry[] {
    return this.#entries
      .map((entry, order) => ({ entry, order }))
      .sort((a, b) => (b.entry.priority ?? 0) - (a.entry.priority ?? 0) || a.order - b.order)
      .map(({ entry }) => entry)
  }

  get(id: string): ImporterEntry | undefined {
    return this.#entries.find((entry) => entry.id === id)
  }

  /**
   * The importer a file's name alone points to, for pickers and file inputs: of several that
   * claim its extension, the general one (the lowest priority), since the particular formats
   * written inside it are told apart by their text (`detect`).
   */
  byName(name: string): ImporterEntry | undefined {
    const extension = extensionOf(name)
    return extension
      ? this.entries.findLast((entry) => entry.extensions.includes(extension))
      : undefined
  }

  /** The importer whose `detect` takes the file first, reading only its probe. */
  detect(input: ImportInput): ImporterEntry | undefined {
    const look = probe(input)
    return this.entries.find((entry) => entry.detect(look))
  }

  /** The reader of an entry, loading a tier-2 importer once. */
  load(entry: ImporterEntry): Promise<KomaImporter> {
    if (!isLazy(entry)) return Promise.resolve(entry)
    let loaded = this.#loaded.get(entry.id)
    if (!loaded) {
      loaded = entry.load().then((importer) => {
        if (importer.id !== entry.id)
          throw Error(`The importer ${entry.id} loaded as ${importer.id}`)
        return importer
      })
      this.#loaded.set(entry.id, loaded)
    }
    return loaded
  }

  /**
   * Reads a file into an `ImportedDeck`. The reader gets a copy of the bytes, so the caller's
   * input is never changed (IO-011).
   */
  async read(input: ImportInput, options: ReadOptions = {}): Promise<ImportedDeck> {
    const entry = options.importer ? this.get(options.importer) : this.detect(input)
    if (!entry) throw new ImportError('unsupported-format', `No importer reads ${input.name}`)
    if (options.from !== undefined && !entry.variants?.includes(options.from))
      throw new ImportError(
        'bad-option',
        `${entry.label} is read as ${entry.variants?.join(', ') || 'one variant only'}`,
      )
    const importer = await this.load(entry)
    const { importer: _, ...readOptions } = options
    return importer.read({ name: input.name, bytes: input.bytes.slice() }, readOptions)
  }
}

/**
 * The importers `koma` and KomaDocs read with: the bundled ones and the tier-2 ones described up
 * front (Beamer, Reveal.js, remark, PDF), whose readers load only when their file is read.
 */
export const bundledImporters = (omit: readonly string[] = []): ImporterRegistry =>
  new ImporterRegistry(
    [...BUNDLED_IMPORTERS, ...LAZY_IMPORTERS].filter((entry) => !omit.includes(entry.id)),
  )
