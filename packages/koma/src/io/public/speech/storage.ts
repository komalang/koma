import { randomUUID } from 'node:crypto'
import { mkdir, readdir, readFile, rename, rm, stat, utimes, writeFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { DEFAULT_SPEECH_SETTINGS, type SpeechSettings } from './contracts'
import { loopbackBase, SpeechRefusal } from './providers'

/** The folder name `koma mcp` keeps its speech settings and cache under (MCP-012). */
const IDENTIFIER = 'koma'

export interface SpeechDirectories {
  config: string
  cache: string
  /** Bytes the WAV cache may hold before the least recently used files go (PRS-011). */
  cacheLimit?: number
}

const SPEECH_CACHE_LIMIT = 500 * 1024 * 1024
/** Trimming stops below the limit so that the next few pages do not trim again at once. */
const CACHE_TARGET = 0.8
/** A temporary file this old belongs to no live writer and may go. */
const STALE_TEMP_MS = 60 * 60 * 1000

/**
 * Where `koma mcp` reads its speech settings and keeps its cache (MCP-012). The language's
 * command line has folders of its own; the macOS app keeps its own beside its bundle identifier.
 */
export function speechDirectories(): SpeechDirectories {
  return {
    config: join(homedir(), 'Library', 'Application Support', IDENTIFIER),
    cache: join(homedir(), 'Library', 'Caches', IDENTIFIER, 'speech-v1'),
  }
}

export function checkedSpeechSettings(value: unknown): SpeechSettings {
  if (typeof value !== 'object' || value === null) throw new SpeechRefusal({ code: 'settings' })
  const settings = value as Partial<SpeechSettings>
  const { provider, baseUrl, model, voice } = settings
  if (
    (provider !== 'system' && provider !== 'openai' && provider !== 'voicevox') ||
    typeof baseUrl !== 'string' ||
    baseUrl.length > 2048 ||
    typeof model !== 'string' ||
    model.length > 256 ||
    typeof voice !== 'string' ||
    voice.length > 256
  )
    throw new SpeechRefusal({ code: 'settings' })
  if (provider !== 'system' && baseUrl.trim()) loopbackBase(baseUrl)
  return { provider, baseUrl: baseUrl.trim(), model: model.trim(), voice: voice.trim() }
}

export async function readSpeechSettings(folder: string): Promise<SpeechSettings> {
  try {
    return checkedSpeechSettings(JSON.parse(await readFile(join(folder, 'speech.json'), 'utf8')))
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return DEFAULT_SPEECH_SETTINGS
    if (error instanceof SpeechRefusal) throw error
    throw new SpeechRefusal({ code: 'settings' })
  }
}

/** Publish whole files so a reader never sees a partial WAV or another writer's JSON. */
export async function atomicSpeechFile(
  folder: string,
  name: string,
  data: string | Buffer,
  signal?: AbortSignal,
) {
  signal?.throwIfAborted()
  await mkdir(folder, { recursive: true, mode: 0o700 })
  const temp = join(folder, `.${randomUUID()}.tmp`)
  try {
    await writeFile(temp, data, { flag: 'wx', mode: 0o600, signal })
    signal?.throwIfAborted()
    await rename(temp, join(folder, name))
  } finally {
    await rm(temp, { force: true })
  }
}

interface CacheFile {
  path: string
  size: number
  mtime: number
  temp: boolean
}

/** The WAV, talk timing and temporary files under a cache folder, without following links. */
async function cacheFiles(folder: string, depth = 0): Promise<CacheFile[]> {
  const entries = await readdir(folder, { withFileTypes: true }).catch(() => [])
  const files: CacheFile[] = []
  for (const entry of entries) {
    const path = join(folder, entry.name)
    if (entry.isDirectory()) {
      if (depth < 2) files.push(...(await cacheFiles(path, depth + 1)))
      continue
    }
    const temp = entry.name.startsWith('.') && entry.name.endsWith('.tmp')
    if (!entry.isFile() || (!temp && !/\.(wav|talk\.json)$/.test(entry.name))) continue
    try {
      const { size, mtimeMs } = await stat(path)
      files.push({ path, size, mtime: mtimeMs, temp })
    } catch {
      // Another writer or a clear removed it meanwhile.
    }
  }
  return files
}

const total = (files: readonly CacheFile[]) => files.reduce((sum, file) => sum + file.size, 0)

const removable = (file: CacheFile, now: number) => !file.temp || now - file.mtime > STALE_TEMP_MS

/** Mark a cached WAV as just used; APFS volumes may not record access times. */
export async function touchSpeechCache(path: string) {
  const now = new Date()
  await utimes(path, now, now).catch(() => {})
}

export async function speechCacheSize(cache: string) {
  return total(await cacheFiles(cache))
}

/**
 * Keep the cache within its limit by removing the least recently used WAVs. Files in
 * progress stay; a file that cannot be removed is skipped. Returns the remaining bytes.
 */
export async function trimSpeechCache(cache: string, limit = SPEECH_CACHE_LIMIT) {
  const files = await cacheFiles(cache)
  let size = total(files)
  if (size <= limit) return size
  const now = Date.now()
  const target = Math.floor(limit * CACHE_TARGET)
  const oldest = files.filter((file) => removable(file, now)).sort((a, b) => a.mtime - b.mtime)
  for (const file of oldest) {
    if (size <= target) break
    try {
      await rm(file.path)
      size -= file.size
    } catch {
      // Keep going: one locked or vanished file must not stop the rest.
    }
  }
  return size
}

/** Remove every cached WAV and talk timing, leaving settings and writes in progress (SET-006). */
export async function clearSpeechCache(cache: string) {
  const now = Date.now()
  for (const file of await cacheFiles(cache))
    if (removable(file, now)) await rm(file.path, { force: true }).catch(() => {})
  return speechCacheSize(cache)
}
