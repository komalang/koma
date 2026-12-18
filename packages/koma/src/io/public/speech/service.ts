import { createHash } from 'node:crypto'
import { readFile, stat } from 'node:fs/promises'
import { join } from 'node:path'
import type { SpeechPart } from '../../../core/notes/speech-plan'
import {
  DEFAULT_SPEECH_SETTINGS,
  MAX_MEASURE_PAGES,
  type SpeechError,
  type SpeechMeasurement,
  type SpeechRequest,
  type SpeechSettings,
} from './contracts'
import { speechOptions } from './discovery'
import { SpeechRefusal, speak } from './providers'
import {
  atomicSpeechFile,
  checkedSpeechSettings,
  clearSpeechCache,
  readSpeechSettings,
  type SpeechDirectories,
  speechCacheSize,
  touchSpeechCache,
  trimSpeechCache,
} from './storage'
import { InvalidWave, MAX_WAVE_BYTES, WaveLimit, wavSeconds } from './wave'

const MAX_INPUT = 128 * 1024
const MAX_PARTS = 512
const MAX_PAUSE = 10
const MAX_BATCH = 2 * 1024 * 1024
const inflight = new Map<string, Promise<Buffer | undefined>>()

function checkedParts(value: unknown): SpeechPart[] {
  if (!Array.isArray(value)) throw new SpeechRefusal({ code: 'settings' })
  if (value.length > MAX_PARTS) throw new SpeechRefusal({ code: 'limit' })
  const parts: SpeechPart[] = []
  let bytes = 0
  for (const part of value) {
    if (typeof part?.text === 'string') {
      const text = part.text.trim()
      bytes += Buffer.byteLength(text)
      const { pause } = part
      if (pause !== undefined && !(pause >= 0 && pause <= MAX_PAUSE))
        throw new SpeechRefusal({ code: 'settings' })
      if (text) parts.push({ text, ...(pause ? { pause } : {}) })
    } else throw new SpeechRefusal({ code: 'settings' })
  }
  if (bytes > MAX_INPUT) throw new SpeechRefusal({ code: 'limit' })
  return parts
}

export function speechHash(value: unknown) {
  return createHash('sha256').update(JSON.stringify(value)).digest('hex')
}

/** Where a section's audio is kept. */
export function speechCacheEntry(
  parts: readonly SpeechPart[],
  settings: SpeechSettings,
  cache: string,
) {
  const { provider, model, voice, baseUrl } = settings
  const key = speechHash([parts, provider, model, voice])
  // Two loopback servers can use the same model/voice names with different weights.
  const folder = provider === 'system' ? join(cache, 'system') : join(cache, speechHash(baseUrl))
  const name = `${key}.wav`
  return { key, folder, name, path: join(folder, name) }
}

async function readCache(path: string): Promise<Buffer | undefined> {
  try {
    if ((await stat(path)).size > MAX_WAVE_BYTES) return undefined
    const wav = await readFile(path)
    wavSeconds(wav)
    await touchSpeechCache(path)
    return wav
  } catch {
    return undefined
  }
}

function generate(
  entry: ReturnType<typeof speechCacheEntry>,
  parts: SpeechPart[],
  settings: SpeechSettings,
  fresh: boolean,
  signal?: AbortSignal,
) {
  const write = async () => {
    signal?.throwIfAborted()
    const cached = fresh ? undefined : await readCache(entry.path)
    signal?.throwIfAborted()
    if (cached) return cached
    const wav = await speak(parts, settings, signal)
    if (wav) await atomicSpeechFile(entry.folder, entry.name, wav, signal)
    return wav
  }

  // Cancelable jobs own their provider request. The unscoped CLI may still share work.
  if (signal) return write()
  const existing = inflight.get(entry.path)
  if (existing) return existing
  const writing = write().finally(() => inflight.delete(entry.path))
  inflight.set(entry.path, writing)
  return writing
}

/** Only what is kept, or new audio whatever is kept; otherwise new audio when none is. */
interface AudioSource {
  lookupOnly?: boolean
  fresh?: boolean
}

async function audio(
  parts: SpeechPart[],
  settings: SpeechSettings,
  cache: string,
  { lookupOnly = false, fresh = false }: AudioSource,
  signal?: AbortSignal,
) {
  const entry = speechCacheEntry(parts, settings, cache)
  const wav = parts.length
    ? await (lookupOnly ? readCache(entry.path) : generate(entry, parts, settings, fresh, signal))
    : undefined
  if (lookupOnly && parts.length && !wav) return null
  return {
    key: entry.key,
    seconds: wav ? wavSeconds(wav) : 0,
    engine: settings.provider,
    voice: settings.voice || 'default',
    data: wav,
  }
}

async function withFallback(
  parts: SpeechPart[],
  settings: SpeechSettings,
  cache: string,
  source: AudioSource = {},
  signal?: AbortSignal,
) {
  try {
    return await audio(parts, settings, cache, source, signal)
  } catch (error) {
    signal?.throwIfAborted()
    // Audio is replaced by the chosen voice alone: what is kept stays when that cannot be reached.
    if (
      source.fresh ||
      settings.provider === 'system' ||
      !(error instanceof SpeechRefusal) ||
      (error.reason.code !== 'offline' && !(error.reason.code === 'settings' && !settings.baseUrl))
    )
      throw error
    const fallback = await audio(parts, DEFAULT_SPEECH_SETTINGS, cache, source, signal)
    return fallback ? { ...fallback, fallback: error.reason.code } : null
  }
}

export function speechError(error: unknown): SpeechError {
  if (error instanceof SpeechRefusal) return error.reason
  if (error instanceof InvalidWave) return { code: 'invalid-audio' }
  if (error instanceof WaveLimit) return { code: 'limit' }
  return { code: 'internal' }
}

/** Trim after new audio; a failed trim never fails playback or measuring. */
const trimmed = <T>(result: T, { cache, cacheLimit }: SpeechDirectories) =>
  trimSpeechCache(cache, cacheLimit).then(
    () => result,
    () => result,
  )

export async function runSpeech(
  request: SpeechRequest,
  dirs: SpeechDirectories,
  signal?: AbortSignal,
) {
  signal?.throwIfAborted()
  const { config, cache } = dirs
  if (request.operation === 'configure') {
    const settings = checkedSpeechSettings(request.settings)
    await atomicSpeechFile(config, 'speech.json', JSON.stringify(settings), signal)
    return settings
  }
  if (request.operation === 'test') {
    const settings = checkedSpeechSettings(request.settings)
    const parts = checkedParts([{ text: request.text }])
    const data = await speak(parts, settings, signal)
    return { seconds: data ? wavSeconds(data) : 0, wav: data?.toString('base64') ?? '' }
  }
  if (request.operation === 'options')
    return speechOptions(request.provider, request.baseUrl, signal)
  if (request.operation === 'cache-size') return speechCacheSize(cache)
  if (request.operation === 'clear-cache') return clearSpeechCache(cache)
  const settings = await readSpeechSettings(config)
  if (request.operation === 'settings') return settings
  if (request.operation === 'cached') {
    const hit = await withFallback(
      checkedParts(request.parts),
      settings,
      cache,
      { lookupOnly: true },
      signal,
    )
    if (!hit) return null
    const { data: _data, ...measured } = hit
    return measured
  }
  if (request.operation === 'synthesize') {
    const result = await withFallback(checkedParts(request.parts), settings, cache, {}, signal)
    if (!result) throw new SpeechRefusal({ code: 'internal' })
    const { data, ...measured } = result
    return trimmed({ ...measured, wav: data?.toString('base64') ?? '' }, dirs)
  }
  if (request.operation === 'measure')
    return trimmed(
      await measurePages(request.pages, settings, cache, { fresh: request.fresh === true }, signal),
      dirs,
    )
  throw new SpeechRefusal({ code: 'settings' })
}

async function measurePages(
  value: unknown,
  settings: SpeechSettings,
  cache: string,
  source: AudioSource,
  signal?: AbortSignal,
) {
  if (
    !Array.isArray(value) ||
    value.length > MAX_MEASURE_PAGES ||
    Buffer.byteLength(JSON.stringify(value)) > MAX_BATCH
  )
    throw new SpeechRefusal({ code: 'limit' })
  // Validate the batch before triggering synthesis and avoid loading multiple pages of audio at once.
  const pages = value.map(checkedParts)
  const measurements: SpeechMeasurement[] = []
  for (const parts of pages) {
    const result = await withFallback(parts, settings, cache, source, signal)
    if (!result) throw new SpeechRefusal({ code: 'internal' })
    const { data: _data, ...measured } = result
    measurements.push(measured)
  }
  return measurements
}
