/**
 * The in-memory file system and fixtures the koma command-line tests run against.
 * Not a test file itself: vitest is not imported, so the layer rules hold.
 */
import { createHash } from 'node:crypto'
import type { ExportJob, ExportResult } from './browser'
import type { Env } from './koma'

/** A file system in memory, and what the command printed. */
export function env(files: Record<string, string | Uint8Array> = {}) {
  const disk = new Map(
    Object.entries(files).map(([k, v]) => [
      k,
      typeof v === 'string' ? new TextEncoder().encode(v) : v,
    ]),
  )
  const out: string[] = []
  const err: string[] = []
  const folders: string[] = []
  const e: Env = {
    read: (path) => {
      const bytes = disk.get(path)
      if (!bytes) throw Object.assign(new Error(`no such file: ${path}`), { code: 'ENOENT' })
      return bytes
    },
    exists: (path) => disk.has(path),
    write: (path, bytes) => void disk.set(path, bytes),
    stdout: (text) => void out.push(text),
    stderr: (text) => void err.push(text),
    makeFolder: (path) => void folders.push(path),
  }
  const text = (path: string) =>
    new TextDecoder('utf-8', { ignoreBOM: true }).decode(disk.get(path))
  return { e, disk, text, out: () => out.join(''), err: () => err.join('') }
}

export const sha = (text: string | Uint8Array) => createHash('sha256').update(text).digest('hex')

export const MESSY =
  '===\ntitle: Talk\n===\n\n+++\n\n[title  : Why echoes]\n[main:\nBody **text**.\n[title]\n]\n'
export const TIDY =
  '===\ntitle: Talk\n===\n\n+++\n\n[title: Why echoes]\n[main:\n  Body **text**.\n[title]\n]\n'
/** A deck the reader finds nothing in. */
export const CLEAN =
  '===\ntitle: Talk\n===\n\n+++\n\n[title: Why echoes]\n[box #memo x=60% y=70% w=30%:\n  Check\n]\n'

/** An export that draws nothing: it hands back the bytes or problems it is given. */
export const exporting = (result: ExportResult) => {
  const jobs: ExportJob[] = []
  return {
    jobs,
    exportDeck: async (job: ExportJob) => {
      jobs.push(job)
      return result
    },
  }
}
