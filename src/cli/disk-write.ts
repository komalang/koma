import { randomUUID } from 'node:crypto'
import {
  closeSync,
  constants,
  fstatSync,
  fsyncSync,
  linkSync,
  lstatSync,
  openSync,
  readFileSync,
  realpathSync,
  renameSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs'
import { basename, dirname, join } from 'node:path'

function statIfPresent(path: string) {
  try {
    return lstatSync(path)
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error
    return undefined
  }
}

export interface CliWriteResult {
  cleanupWarning: { temporaryPath: string; message: string }
}

/** Whole-file publication; wx must fail rather than replace any existing directory entry. */
export function writeCliFile(
  path: string,
  bytes: Uint8Array,
  options: { flag: 'wx' | 'w' } = { flag: 'w' },
): undefined | CliWriteResult {
  const parent = realpathSync(dirname(path))
  const target = join(parent, basename(path))
  const temporary = join(parent, `.koma-${randomUUID()}.tmp`)
  let created: { dev: number; ino: number } | undefined
  let completed = false
  let result: CliWriteResult | undefined
  try {
    const fd = openSync(
      temporary,
      constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL | constants.O_NOFOLLOW,
      0o600,
    )
    try {
      const stat = fstatSync(fd)
      created = { dev: stat.dev, ino: stat.ino }
      writeFileSync(fd, bytes)
      fsyncSync(fd)
    } finally {
      closeSync(fd)
    }
    if (realpathSync(dirname(path)) !== parent) throw Error('Output directory changed')
    const candidate = lstatSync(temporary)
    if (
      candidate.isSymbolicLink() ||
      candidate.dev !== created.dev ||
      candidate.ino !== created.ino
    )
      throw Error('Temporary output changed')
    // Same-parent hard links publish complete bytes exclusively. Never fall back to rename
    // for wx: unsupported filesystems must fail without overwriting another writer's file.
    if (options.flag === 'wx') {
      linkSync(temporary, target)
      const copy = openSync(target, constants.O_RDONLY | constants.O_NOFOLLOW)
      try {
        const stat = fstatSync(copy)
        const output = readFileSync(copy)
        if (stat.dev !== created.dev || stat.ino !== created.ino || !output.equals(bytes))
          throw Error('Created output did not match the prepared bytes')
      } finally {
        closeSync(copy)
      }
    } else renameSync(temporary, target)
    // A published destination is never removed, even if cleanup subsequently fails.
    completed = true
  } finally {
    // Best-effort ownership check only: Node has no conditional unlink by inode. A writer
    // replacing this pathname after lstat can still have its replacement unlinked. Cleanup
    // assumes exclusive control of our random staging path, not arbitrary hostile writers.
    try {
      if (created) {
        const candidate = statIfPresent(temporary)
        if (
          candidate &&
          !candidate.isSymbolicLink() &&
          candidate.dev === created.dev &&
          candidate.ino === created.ino
        )
          unlinkSync(temporary)
      }
    } catch (error) {
      if (completed)
        result = {
          cleanupWarning: {
            temporaryPath: temporary,
            message: error instanceof Error ? error.message : String(error),
          },
        }
      // Before completion, preserve the original write or verification failure instead.
    }
  }
  return result
}
