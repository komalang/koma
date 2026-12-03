import {
  closeSync,
  constants,
  fstatSync,
  lstatSync,
  openSync,
  readFileSync,
  realpathSync,
} from 'node:fs'
import { basename, dirname, extname, join, resolve } from 'node:path'
import { buildDeck, type Document } from '../../../core/model/deck'
import { readText } from '../../../io/public/text-format'
import { decodeSource } from '../../source-bytes'
import { type Env, Failure, readBytes } from '../common'

class PinnedFileError extends Error {}

export class ToolReadError extends Error {
  constructor(
    readonly reason: 'no-document' | 'internal',
    message: string,
  ) {
    super(message)
  }
}

export interface ManagedFile {
  readonly id: string
  readonly path: string
  readonly isPackage: boolean
  readonly readBytes: () => Uint8Array
}

export interface LoadedDeck {
  readonly digest: string
  readonly text: string
  readonly deck: Document
}

function isAllowedDeckPath(inputPath: string): boolean {
  if (inputPath.length === 0 || /[\\/]$/.test(inputPath)) return false
  const ext = extname(basename(inputPath)).toLowerCase()
  return ext === '.koma' || ext === '.komadoc'
}

function assertNoSymlinkAncestors(dirPath: string): void {
  const ancestors: string[] = []
  let current = dirPath
  while (true) {
    ancestors.push(current)
    const parent = dirname(current)
    if (parent === current) break
    current = parent
  }
  ancestors.reverse()
  for (const dir of ancestors) {
    const stat = lstatSync(dir)
    if (stat.isSymbolicLink() || !stat.isDirectory()) {
      throw new PinnedFileError('Parent path must not contain symbolic links')
    }
  }
}

/**
 * Pins an explicitly named regular `.koma` or `.komadoc` file on disk and returns a safe reader
 * that refuses symlinks (including in parent paths), non-regular files, parent directory swaps,
 * and replacement with a different file (MCP-011).
 */
export function pinReadOnlyFile(inputPath: string): () => Uint8Array {
  if (!isAllowedDeckPath(inputPath)) {
    throw new PinnedFileError('Only .koma and .komadoc files can be opened')
  }
  const abs = resolve(inputPath)
  const inputDir = dirname(abs)
  const fileName = basename(abs)
  let parentReal: string
  let target: string
  let pinnedDev: number
  let pinnedIno: number

  try {
    assertNoSymlinkAncestors(inputDir)
    const initial = lstatSync(abs)
    if (initial.isSymbolicLink() || !initial.isFile()) {
      throw new PinnedFileError('Only explicitly named regular files can be opened')
    }
    parentReal = realpathSync(inputDir)
    target = join(parentReal, fileName)
    const fd = openSync(target, constants.O_RDONLY | constants.O_NOFOLLOW)
    try {
      const stat = fstatSync(fd)
      if (!stat.isFile() || stat.dev !== initial.dev || stat.ino !== initial.ino) {
        throw new PinnedFileError('Named regular file changed while opening')
      }
      assertNoSymlinkAncestors(inputDir)
      if (realpathSync(inputDir) !== parentReal) {
        throw new PinnedFileError('Parent path must not contain symbolic links')
      }
      pinnedDev = stat.dev
      pinnedIno = stat.ino
    } finally {
      closeSync(fd)
    }
  } catch (error) {
    if (error instanceof PinnedFileError) throw error
    throw new PinnedFileError('Only explicitly named regular files can be opened')
  }

  return () => {
    try {
      assertNoSymlinkAncestors(inputDir)
      if (
        lstatSync(parentReal).isSymbolicLink() ||
        realpathSync(parentReal) !== parentReal ||
        realpathSync(inputDir) !== parentReal
      ) {
        throw new PinnedFileError('Document directory boundary changed')
      }
      const before = lstatSync(target)
      if (
        before.isSymbolicLink() ||
        !before.isFile() ||
        before.dev !== pinnedDev ||
        before.ino !== pinnedIno
      ) {
        throw new PinnedFileError('Document was replaced or is no longer a regular file')
      }
      const fd = openSync(target, constants.O_RDONLY | constants.O_NOFOLLOW)
      try {
        const stat = fstatSync(fd)
        if (!stat.isFile() || stat.dev !== pinnedDev || stat.ino !== pinnedIno) {
          throw new PinnedFileError('Document was replaced while reading')
        }
        const bytes = readFileSync(fd)
        const after = fstatSync(fd)
        const pathStat = lstatSync(target)
        if (
          pathStat.isSymbolicLink() ||
          !pathStat.isFile() ||
          pathStat.dev !== pinnedDev ||
          pathStat.ino !== pinnedIno ||
          after.size !== stat.size ||
          after.mtimeMs !== stat.mtimeMs ||
          after.ctimeMs !== stat.ctimeMs
        ) {
          throw new PinnedFileError('Document changed while reading')
        }
        return new Uint8Array(bytes.buffer, bytes.byteOffset, bytes.byteLength)
      } finally {
        closeSync(fd)
      }
    } catch (error) {
      if (error instanceof PinnedFileError) throw error
      throw new PinnedFileError('Document is no longer readable as the originally named file')
    }
  }
}

/** Assigns path-free document IDs and binds each entry to its safe reader (MCP-004, MCP-011). */
export function openManagedFiles(env: Env, files: readonly string[]): ManagedFile[] {
  const counts = new Map<string, number>()
  return files.map((file) => {
    if (!isAllowedDeckPath(file)) {
      throw new Failure('usage', 'koma mcp: only .koma and .komadoc files are supported')
    }
    const base = basename(file) || 'document'
    const seen = (counts.get(base) ?? 0) + 1
    counts.set(base, seen)
    let reader: () => Uint8Array
    if (env.pinReadOnlyFile) {
      try {
        reader = env.pinReadOnlyFile(file)
      } catch (error) {
        const detail = error instanceof PinnedFileError ? error.message : 'cannot open regular file'
        throw new Failure('io', `koma mcp: ${detail}`)
      }
    } else {
      reader = () => readBytes(env, file)
    }
    return {
      id: seen === 1 ? base : `${base}#${seen}`,
      path: file,
      isPackage: /\.komadoc$/i.test(file),
      readBytes: reader,
    }
  })
}

export async function decodeManagedBytes(entry: ManagedFile, bytes: Uint8Array, digest: string) {
  let rawSource: string
  if (entry.isPackage) {
    try {
      const { readKomaDoc } = await import('../../../io/public/komadoc-archive')
      const opened = await readKomaDoc(bytes)
      rawSource = opened.source
    } catch {
      throw new ToolReadError('internal', 'Document is not a valid .komadoc package.')
    }
  } else {
    try {
      rawSource = decodeSource(bytes)
    } catch {
      throw new ToolReadError('internal', 'Document is not a valid UTF-8 Koma text source.')
    }
  }
  const { text } = readText(rawSource)
  const deck = buildDeck(text)
  return { digest, text, deck }
}
