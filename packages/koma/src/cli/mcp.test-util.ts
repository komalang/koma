/**
 * The in-memory file system and stdio the koma mcp tests run against, and the deck they read.
 * Not a test file itself: vitest is not imported, so the layer rules hold.
 */
import type { Env } from './koma'

export function memoryEnv(
  files: Record<string, string | Uint8Array>,
  stdinLines: readonly string[] = [],
) {
  const disk = new Map<string, Uint8Array>(
    Object.entries(files).map(([path, value]) => [
      path,
      typeof value === 'string' ? new TextEncoder().encode(value) : new Uint8Array(value),
    ]),
  )
  const readPaths: string[] = []
  const writePaths: string[] = []
  const out: string[] = []
  const err: string[] = []
  const e: Env = {
    read: (path) => {
      readPaths.push(path)
      const bytes = disk.get(path)
      if (!bytes) throw Object.assign(new Error(`no such file: ${path}`), { code: 'ENOENT' })
      return bytes
    },
    exists: (path) => disk.has(path),
    write: (path, bytes) => {
      writePaths.push(path)
      disk.set(path, bytes)
    },
    stdout: (text) => void out.push(text),
    stderr: (text) => void err.push(text),
    makeFolder: () => {},
    stdin: (async function* () {
      const joined = stdinLines.map((line) => `${line}\n`).join('')
      // Split across arbitrary UTF-8 byte chunks to test stdio framing.
      const encoded = new TextEncoder().encode(joined)
      for (let i = 0; i < encoded.length; i += 17) {
        yield encoded.subarray(i, i + 17)
      }
    })(),
  }
  return {
    e,
    disk,
    readPaths,
    writePaths,
    out: () => out.join(''),
    err: () => err.join(''),
  }
}

export const SYNTHETIC_DECK = [
  '===',
  'title: Synthetic Deck',
  'size: 16:9',
  'theme: default',
  '===',
  '[title #cover-title: Cover Heading]',
  '[subtitle: First page subtitle]',
  '"""',
  'Speaker note on page 1.',
  '"""',
  '+++',
  '[title #p2-title: Second Page Heading]',
  '[box #p2-body: Unique marker PAGE_TWO_ONLY]',
  '"""',
  'Speaker note on page 2 only.',
  '"""',
  '+++',
  '[title #p3-title: Third Page Heading]',
  '[box #p3-body: Unique marker PAGE_THREE_ONLY]',
  '"""',
  'Speaker note on page 3 only.',
  '"""',
  '',
].join('\n')
