/**
 * Figures brought into a deck's folder (AST-001, AST-002, AST-004): copied
 * into the folder the deck keeps its pictures in (`assets/` when it has none)
 * under their own name, never over another file, and a file already in the
 * folder is used where it is.
 */

import type { DocumentByteFile } from './document-files'

/** What saving an asset needs of a folder from the File System Access API. */
export interface AssetFolder {
  /** A local host can capture the selected document's validated theme closure without writes. */
  readThemePackage?(source: string): Promise<readonly DocumentByteFile[]>
  /** A local session writes Edit Theme's copy into a new `themes/<name>/` folder (FP-019). */
  createThemeCopy?(
    name: string,
    files: readonly DocumentByteFile[],
  ): Promise<{ folder: string; reference: string }>
  /** A restricted local host may atomically create a selected table without exposing arbitrary files. */
  saveTable?(file: File, current: () => boolean): Promise<string>
  /** Enumerating enables portable case- and normalization-aware collision checks. */
  entries?(): AsyncIterableIterator<[string, unknown]>
  /** A local session can read the document's theme and its CSS and JSON again, by path (IO-001). */
  readTheme?(): Promise<ReadonlyMap<string, { text: string; file: File }> | undefined>
  /**
   * A local session reads a style sheet the deck's `css:` names again (IO-008): its text and its
   * bytes as on disk, or undefined when the file is gone, too large or not UTF-8. Rejects when it
   * cannot tell, such as while the file is being written or the session's server is not answering.
   */
  readStyleSheet?(path: string): Promise<{ text: string; file: File } | undefined>
  /**
   * A local session reads a picture or font a style sheet newly loads (CLI-009): what was not
   * read when the deck opened. Undefined when it is not there or too large.
   */
  readAsset?(path: string): Promise<File | undefined>
  /** A local session can refresh a referenced image without writing it. */
  readImage?(path: string, version?: string): Promise<{ file: File; version: string } | undefined>
  /** A restricted host may resolve only a CSV named in this current Koma source. */
  readTable?(source: string, path: string): Promise<File>
  getDirectoryHandle(name: string, options?: { create?: boolean }): Promise<AssetFolder>
  getFileHandle(
    name: string,
    options?: { create?: boolean },
  ): Promise<{
    getFile(): Promise<File>
    createWritable(): Promise<{
      write(data: Blob): Promise<void>
      close(): Promise<void>
      abort?(): Promise<void>
    }>
  }>
  /** The path from this folder to `handle`, or null when it is outside. */
  resolve?(handle: unknown): Promise<string[] | null>
}

const ASSETS = 'assets'

/** The file's name as it may be kept: its own, with characters a path cannot hold made `-`. */
export function assetName(name: string): string {
  const base = name.split(/[/\\]/).pop() ?? ''
  const kept = [...base]
    .map((char) => (char.charCodeAt(0) < 0x20 || '<>:"|?*'.includes(char) ? '-' : char))
    .join('')
    .trim()
    .replace(/^\.+/, '')
  return kept === '' ? 'image' : kept
}

/** A portable name for a selected resource; source paths authored by users are never rewritten. */
export function resourceName(name: string): string {
  let value = assetName(name)
    .normalize('NFC')
    .replace(/[?#%\x7f]/g, '-')
    .replace(/[. ]+$/, '')
  if (!value) value = 'asset'
  if (/^(con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(value)) value = `_${value}`
  return value
}

/** `name` with `-n` before its extension. */
export const numberedResourceName = (name: string, n: number) => {
  const dot = name.lastIndexOf('.')
  return dot > 0 ? `${name.slice(0, dot)}-${n}${name.slice(dot)}` : `${name}-${n}`
}

async function sameContent(a: Blob, b: Blob): Promise<boolean> {
  if (a.size !== b.size) return false
  const [x, y] = await Promise.all([a.arrayBuffer(), b.arrayBuffer()])
  const left = new Uint8Array(x)
  const right = new Uint8Array(y)
  return left.every((byte, index) => byte === right[index])
}

/**
 * Keeps `file` in the folder's `into` folder (`assets/` unless the deck keeps its pictures
 * elsewhere, AST-001) and returns its path from the folder: an equal file there is used again,
 * and a different one with the same name makes this one `name-2`, `name-3` and so on.
 */
const assetWrites = new WeakMap<AssetFolder, Promise<unknown>>()

/** Same-handle calls share a queue; FSA cannot atomically exclude other handles/processes. */
export function saveAsset(
  root: AssetFolder,
  file: File,
  stillCurrent: () => boolean = () => true,
  into: string = ASSETS,
): Promise<string> {
  const next = (assetWrites.get(root) ?? Promise.resolve()).then(() =>
    writeAsset(root, file, stillCurrent, into),
  )
  assetWrites.set(
    root,
    next.catch(() => {}),
  )
  return next
}

async function writeAsset(
  root: AssetFolder,
  file: File,
  stillCurrent: () => boolean,
  into: string,
) {
  const check = () => {
    if (!stillCurrent()) throw new Error('Asset copy changed or was cancelled')
  }
  check()
  const folder = into.split('/').filter((part) => part !== '' && part !== '.')
  if (!folder.length || folder.includes('..')) throw new Error('Invalid asset folder')
  let assets = root
  for (const part of folder) {
    assets = await assets.getDirectoryHandle(part, { create: true })
    check()
  }
  const at = folder.join('/')
  const name = resourceName(file.name)
  const key = (value: string) => value.normalize('NFC').toLowerCase()
  const known = new Map<string, string>()
  if (assets.entries) {
    for await (const [entry] of assets.entries()) {
      check()
      const normalized = key(entry)
      if (known.has(normalized) && known.get(normalized) !== entry)
        throw Error('Existing asset names collide across filesystems')
      known.set(normalized, entry)
    }
  }
  for (let n = 1; ; n++) {
    const candidate = n === 1 ? name : numberedResourceName(name, n)
    const existingName = known.get(key(candidate)) ?? candidate
    try {
      const existing = await assets.getFileHandle(existingName)
      check()
      const saved = await existing.getFile()
      check()
      const same = await sameContent(saved, file)
      check()
      if (same) return `${at}/${existingName}`
    } catch (error) {
      if (!(error instanceof DOMException && error.name === 'NotFoundError')) throw error
      check()
      const handle = await assets.getFileHandle(candidate, { create: true })
      check()
      const empty = async () => {
        const saved = await handle.getFile()
        check()
        if (saved.size !== 0) throw new Error('Asset destination changed before writing')
      }
      await empty()
      const writable = await handle.createWritable()
      try {
        check()
        await empty()
        await writable.write(file)
        check()
        await empty()
        await writable.close()
      } catch (error) {
        await writable.abort?.().catch(() => {})
        throw error
      }
      check()
      return `${at}/${candidate}`
    }
  }
}

/** Where `handle` is inside the folder, as a path, or undefined when it is outside it. */
export async function pathInFolder(
  root: AssetFolder,
  handle: unknown,
): Promise<string | undefined> {
  if (!handle) return undefined
  try {
    const parts = await root.resolve?.(handle)
    return parts && parts.length > 0 ? parts.join('/') : undefined
  } catch {
    // Not a handle the folder can place, such as one from another window.
    return undefined
  }
}

/** `name`, or `name-2` and so on, whichever the folder does not have yet. */
export async function freeName(folder: AssetFolder, name: string): Promise<string> {
  for (let n = 1; ; n++) {
    const candidate = n === 1 ? name : numberedResourceName(name, n)
    try {
      await folder.getFileHandle(candidate)
    } catch (error) {
      if (error instanceof DOMException && error.name === 'NotFoundError') return candidate
      throw error
    }
  }
}
