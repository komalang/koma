import type { DocumentSnapshot } from './document'
import { collectDocumentFiles, type DocumentByteFile } from './document-files'

/** A portable folder in a ZIP. Import is by unpacking and Open Folder, not opening this ZIP. */
export async function writeDocumentArchive(
  snapshot: DocumentSnapshot,
  sourceName = 'deck.koma',
  approved: readonly DocumentByteFile[] = [],
): Promise<Uint8Array> {
  const files = await collectDocumentFiles(snapshot, sourceName, approved)
  const { default: JSZip } = await import('jszip')
  const zip = new JSZip()
  for (const file of files) zip.file(file.path, file.bytes)
  return zip.generateAsync({ type: 'uint8array', compression: 'STORE' })
}

/** The same archive as a Blob, as a browser download would carry it. */
export async function writeDocumentPackage(
  snapshot: DocumentSnapshot,
  sourceName = 'deck.koma',
  approved: readonly DocumentByteFile[] = [],
): Promise<Blob> {
  return new Blob([new Uint8Array(await writeDocumentArchive(snapshot, sourceName, approved))], {
    type: 'application/zip',
  })
}
