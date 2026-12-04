import {
  type CsvTableResult,
  MAX_CSV_BYTES,
  readCsvTable,
} from '../../core/lang/semantics/charts/csv'
import { csvPath, type TableReference } from '../../core/model/resources/table-resources'
import type { AssetFolder } from './assets'
import { MAX_DOCUMENT_ASSETS, MAX_DOCUMENT_BYTES } from './document-assets'
import type { DocumentByteFile } from './document-files'

/** The caller supplies a file only from the currently approved folder capability. */
export interface TableFile {
  size: number
  arrayBuffer(): Promise<ArrayBuffer>
}

/** Opens one named CSV below a folder already approved by the user; never creates anything. */
export async function openTableInFolder(root: AssetFolder, path: string): Promise<TableFile> {
  if (csvPath(path) !== path) throw Error('Invalid CSV resource path')
  const parts = path.split('/')
  const name = parts.pop()
  if (!name) throw Error('Invalid CSV resource path')
  let folder = root
  for (const part of parts) folder = await folder.getDirectoryHandle(part)
  return (await folder.getFileHandle(name)).getFile()
}

/** Capture the exact CSV closure for a portable copy; refuse invalid, missing or stale inputs. */
export async function collectTableFiles(
  refs: readonly TableReference[],
  open: (path: string) => Promise<TableFile>,
  current: () => boolean,
): Promise<DocumentByteFile[]> {
  if (refs.some((ref) => ref.error || !ref.path || csvPath(ref.path) !== ref.path))
    throw Error('An invalid CSV reference cannot be packaged')
  const paths = [...new Set(refs.flatMap((ref) => (ref.path ? [ref.path] : [])))]
  if (paths.length > MAX_DOCUMENT_ASSETS) throw Error('Too many table resources')
  const output: DocumentByteFile[] = []
  let total = 0
  for (const path of paths) {
    if (!current()) throw Error('Document changed during CSV collection')
    const file = await open(path)
    if (!current()) throw Error('Document changed during CSV collection')
    if (!Number.isSafeInteger(file.size) || file.size < 0 || file.size > MAX_CSV_BYTES)
      throw Error('CSV exceeds the size limit')
    total += file.size
    if (total > MAX_DOCUMENT_BYTES) throw Error('CSV resources exceed the total size limit')
    const bytes = new Uint8Array(await file.arrayBuffer())
    if (!current() || bytes.length !== file.size) throw Error('CSV changed while collecting')
    output.push({ path, bytes })
  }
  return output
}

/**
 * Read only explicitly referenced CSV files, once per path. No partial snapshot is returned if
 * the document or its folder changes during asynchronous reads. This function never writes.
 */
export async function loadTableResources(
  refs: readonly TableReference[],
  open: (path: string) => Promise<TableFile>,
  current: () => boolean,
): Promise<ReadonlyMap<string, CsvTableResult> | undefined> {
  const paths = [
    ...new Set(
      refs.flatMap((ref) => (ref.path && csvPath(ref.path) === ref.path ? [ref.path] : [])),
    ),
  ]
  if (paths.length > MAX_DOCUMENT_ASSETS) throw Error('Too many table resources')
  const tables = new Map<string, CsvTableResult>()
  let total = 0
  for (const path of paths) {
    if (!current()) return undefined
    try {
      const file = await open(path)
      if (!current()) return undefined
      if (!Number.isSafeInteger(file.size) || file.size < 0 || file.size > MAX_CSV_BYTES)
        throw Error('CSV exceeds the size limit')
      total += file.size
      if (total > MAX_DOCUMENT_BYTES) throw Error('CSV resources exceed the total size limit')
      const bytes = new Uint8Array(await file.arrayBuffer())
      if (!current()) return undefined
      if (bytes.byteLength !== file.size) throw Error('CSV changed while reading')
      tables.set(path, readCsvTable(bytes, /\.tsv$/i.test(path) ? '\t' : ','))
    } catch {
      if (!current()) return undefined
      tables.set(path, { error: 'CSV resource is unavailable or exceeds the size limit' })
    }
  }
  return current() ? tables : undefined
}
