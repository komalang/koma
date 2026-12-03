import type { DocumentSnapshot } from './document'
import type { DocumentByteFile } from './document-files'
import { relocateKomaDoc } from './komadoc-relocate'
import { writeKomaDoc } from './komadoc-write'

/** The package on disk is no longer the baseline this save started from (IO-003). */
export class KomaDocChangedError extends Error {
  constructor() {
    super('Koma document changed on disk')
  }
}

/** Saves a package only if both the document and its exact disk baseline still match. */
export async function saveKomaDoc(
  handle: FileSystemFileHandle,
  baseline: Uint8Array,
  snapshot: DocumentSnapshot,
  approved: readonly DocumentByteFile[],
  metadata: Readonly<Record<string, unknown>> | undefined,
  current: () => boolean,
  /** The cover written with it (KDOC-013); left out when absent or not a small PNG. */
  preview?: Uint8Array,
): Promise<Uint8Array> {
  const expected = new Uint8Array(baseline)
  if (relocateKomaDoc(snapshot, approved, true).snapshot.text !== snapshot.text)
    throw Error('Package source needs relocation before it can be saved in place')
  const data = await writeKomaDoc(snapshot, approved, metadata, true, false, preview)
  const checkCurrent = () => {
    if (!current()) throw Error('Koma document changed while saving')
  }
  const same = async (bytes: Uint8Array) => {
    checkCurrent()
    const file = await handle.getFile()
    checkCurrent()
    if (file.size !== bytes.length) return false
    const disk = new Uint8Array(await file.arrayBuffer())
    checkCurrent()
    return disk.length === bytes.length && disk.every((byte, index) => byte === bytes[index])
  }
  if (!(await same(expected))) throw new KomaDocChangedError()
  checkCurrent()
  const writable = await handle.createWritable()
  let closed = false
  try {
    if (!(await same(expected))) throw new KomaDocChangedError()
    await writable.write(new Blob([new Uint8Array(data)], { type: 'application/zip' }))
    if (!(await same(expected))) throw new KomaDocChangedError()
    checkCurrent()
    await writable.close()
    closed = true
  } catch (error) {
    if (!closed) await writable.abort?.().catch(() => {})
    throw error
  }
  // The bytes are committed now: a newer edit cannot undo that, so the read-back only checks
  // the disk. Callers decide from their own revision whether the newest text is saved.
  const back = await handle.getFile()
  const disk = new Uint8Array(await back.arrayBuffer())
  if (disk.length !== data.length || !disk.every((byte, index) => byte === data[index]))
    throw Error('Saved Koma document did not match its read-back')
  return data
}
