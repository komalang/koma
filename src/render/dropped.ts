import { tableFromCells, tableFromTsv } from '../core/lang/semantics/tables/table'

/** A file dropped or pasted into Koma, with its place on disk when the browser gives it. */
export interface DroppedFile {
  file: File
  /** A File System Access handle, to find out whether the file is already in the deck's folder. */
  handle?: Promise<unknown>
}

interface WithHandle {
  getAsFileSystemHandle?: () => Promise<unknown>
}

/**
 * The files in `data`, read at once: the browser empties the list as soon
 * as the drop or paste event is over (AST-001, AST-002).
 */
export function droppedFiles(data: DataTransfer | null): DroppedFile[] {
  if (!data) return []
  const found: DroppedFile[] = []
  for (const item of data.items) {
    if (item.kind !== 'file') continue
    const file = item.getAsFile()
    if (!file) continue
    const handle = (item as DataTransferItem & WithHandle).getAsFileSystemHandle?.()
    found.push(handle ? { file, handle } : { file })
  }
  return found
}

/** Whether a drag carries files, so a drop target can accept it. */
export const carriesFiles = (data: DataTransfer | null) => data?.types.includes('Files') ?? false

/** The clipboard's cells as a Markdown table: tab-separated text, or else an HTML table. */
export function tableFromClipboard(data: Pick<DataTransfer, 'getData'>): string | undefined {
  const fromText = tableFromTsv(data.getData('text/plain'))
  if (fromText) return fromText
  const html = data.getData('text/html')
  if (!html.includes('<table') || typeof DOMParser === 'undefined') return undefined
  const rows = new DOMParser().parseFromString(html, 'text/html').querySelectorAll('tr')
  return tableFromCells(
    [...rows].map((row) => [...row.cells].map((cell) => cell.textContent ?? '')),
  )
}
