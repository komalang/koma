/**
 * The reader the Marp, Slidev and Quarto importers share (IO-016): the file's settings and pages,
 * read by its slide tool's rules into page drafts, then into the imported form. It loads only
 * when such a file is read.
 */
import { decodeText, type ImportInput } from '../importer'
import { ImportError, type ImportedDeck, type ImportedMetadata } from '../ir'
import { type SlideFormat, splitFrontmatter } from './detect'
import { readMarp } from './marp'
import { readQuarto } from './quarto'
import { type PageDraft, Reading, slideOf } from './reading'
import { readSettings, type Settings } from './settings'
import { readSlidev } from './slidev'

type FormatReader = (
  body: string,
  settings: Settings,
  reading: Reading,
) => { metadata: ImportedMetadata; drafts: PageDraft[] }

const READERS: Record<SlideFormat, FormatReader> = {
  marp: readMarp,
  slidev: readSlidev,
  quarto: readQuarto,
}

export function readSlides(input: ImportInput, format: SlideFormat): ImportedDeck {
  const reading = new Reading(format)
  const raw = decodeText(input.bytes)
  if (raw === undefined)
    throw new ImportError('unreadable', `${input.name} is not a valid UTF-8 ${reading.label} file`)
  const { yaml, body } = splitFrontmatter(raw.replace(/\r\n?/g, '\n'))
  const { metadata, drafts } = READERS[format](body, readSettings(yaml, reading), reading)
  const slides = drafts.map((draft, index) => {
    reading.page = index + 1
    return slideOf(draft, reading)
  })
  return { format: { id: format }, metadata, slides, assets: [], warnings: reading.warnings }
}
