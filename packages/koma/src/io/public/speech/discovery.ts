import { execFile } from 'node:child_process'
import type { SpeechOptions, SpeechSettings, SpeechVoice } from './contracts'
import { endpoint, local, loopbackBase, MAX_JSON_BYTES, SpeechRefusal } from './providers'

/** Discovery answers Settings while the user waits: a stalled server is treated as offline. */
const DISCOVERY_TIMEOUT = 8_000
const MAX_SAY_LIST = 1024 * 1024
const MAX_ENTRIES = 2048
const MAX_TEXT = 256

const text = (value: unknown): value is string =>
  typeof value === 'string' && value.trim().length > 0 && value.length <= MAX_TEXT

/**
 * The voices `say -v '?'` lists, one per line as `Name   ja_JP    # sample`. A name may hold
 * spaces and brackets, such as `Eddy (English (UK))`; lines of any other shape are skipped.
 */
export function parseSayVoices(output: string): SpeechVoice[] {
  const voices = new Map<string, SpeechVoice>()
  for (const line of output.split('\n')) {
    const match = /^(.+?)\s+([a-z]{2,3}(?:[_-][A-Za-z0-9]+)*)\s+#/.exec(line)
    const name = match?.[1]?.trim()
    const locale = match?.[2]
    if (!name || !locale || name.length > MAX_TEXT || voices.has(name)) continue
    voices.set(name, { id: name, name, detail: locale })
    if (voices.size >= MAX_ENTRIES) break
  }
  return [...voices.values()]
}

/** Every style of every VOICEVOX speaker, as `GET /speakers` lists them; the style ID is kept. */
export function parseVoicevoxSpeakers(value: unknown): SpeechVoice[] {
  if (!Array.isArray(value)) throw new SpeechRefusal({ code: 'settings' })
  const voices: SpeechVoice[] = []
  for (const speaker of value) {
    if (!text(speaker?.name) || !Array.isArray(speaker.styles)) continue
    for (const style of speaker.styles as unknown[]) {
      if (typeof style !== 'object' || style === null) continue
      const { id, name } = style as { id?: unknown; name?: unknown }
      if (!Number.isSafeInteger(id) || (id as number) < 0 || !text(name)) continue
      voices.push({ id: String(id), name: speaker.name, detail: name })
      if (voices.length >= MAX_ENTRIES) return voices
    }
  }
  return voices
}

/** The model IDs of an OpenAI-compatible `GET /v1/models`: `{ data: [{ id }] }`. */
export function parseOpenAiModels(value: unknown): string[] {
  const data = (value as { data?: unknown } | null)?.data
  if (!Array.isArray(data)) return []
  const ids = data.flatMap((model) => (text(model?.id) ? [model.id as string] : []))
  return [...new Set(ids)].slice(0, MAX_ENTRIES)
}

/**
 * The voices of a `GET /v1/audio/voices`, which servers shape differently: a list, or one under
 * `voices` or `data`, of names or of objects with `id`, `voice_id` or `name`.
 */
export function parseOpenAiVoices(value: unknown): SpeechVoice[] {
  const list = Array.isArray(value)
    ? value
    : ((value as { voices?: unknown; data?: unknown } | null)?.voices ??
      (value as { data?: unknown } | null)?.data)
  if (!Array.isArray(list)) return []
  const voices = new Map<string, SpeechVoice>()
  for (const item of list) {
    const id = text(item) ? item : [item?.id, item?.voice_id, item?.name].find(text)
    if (!id || voices.has(id)) continue
    const name = text(item?.name) ? (item.name as string) : id
    voices.set(id, { id, name })
    if (voices.size >= MAX_ENTRIES) break
  }
  return [...voices.values()]
}

/** The installed macOS voices. `say` is run without a shell and its output is bounded. */
function systemVoices(signal: AbortSignal): Promise<SpeechVoice[]> {
  if (process.platform !== 'darwin') return Promise.reject(new SpeechRefusal({ code: 'system' }))
  return new Promise((resolve, reject) => {
    execFile(
      '/usr/bin/say',
      ['-v', '?'],
      { encoding: 'utf8', maxBuffer: MAX_SAY_LIST, signal, timeout: DISCOVERY_TIMEOUT },
      (error, stdout) =>
        error ? reject(new SpeechRefusal({ code: 'system' })) : resolve(parseSayVoices(stdout)),
    )
  })
}

function json(data: Buffer): unknown {
  try {
    return JSON.parse(data.toString('utf8'))
  } catch {
    throw new SpeechRefusal({ code: 'settings' })
  }
}

/** An optional endpoint: what it answers, or nothing when the server lacks it. */
async function optional(base: URL, path: string, signal: AbortSignal) {
  try {
    return json(await local(endpoint(base, path), 'GET', MAX_JSON_BYTES, undefined, signal))
  } catch (error) {
    signal.throwIfAborted()
    if (error instanceof SpeechRefusal && error.reason.code === 'offline') throw error
    return undefined
  }
}

async function openAiOptions(base: URL, signal: AbortSignal): Promise<SpeechOptions> {
  const v1 = base.pathname.replace(/\/+$/, '').endsWith('/v1') ? '' : '/v1'
  // The models list answers whether the server is there at all; voices are an extension.
  const models = parseOpenAiModels(
    json(await local(endpoint(base, `${v1}/models`), 'GET', MAX_JSON_BYTES, undefined, signal)),
  )
  const voices =
    (await optional(base, `${v1}/audio/voices`, signal)) ??
    (v1 ? await optional(base, '/audio/voices', signal) : undefined)
  return { models, voices: parseOpenAiVoices(voices) }
}

/**
 * What a provider offers, for Settings › Speech to choose from (SET-006). A server is reached only
 * at the loopback URL the speech settings themselves accept; an unreachable one is `offline`.
 */
export async function speechOptions(
  provider: SpeechSettings['provider'],
  baseUrl: string,
  cancelled?: AbortSignal,
): Promise<SpeechOptions> {
  const timeout = AbortSignal.timeout(DISCOVERY_TIMEOUT)
  const signal = cancelled ? AbortSignal.any([cancelled, timeout]) : timeout
  try {
    if (provider === 'system') return { voices: await systemVoices(signal), models: [] }
    if (provider !== 'openai' && provider !== 'voicevox')
      throw new SpeechRefusal({ code: 'settings' })
    if (typeof baseUrl !== 'string' || !baseUrl.trim() || baseUrl.length > 2048)
      throw new SpeechRefusal({ code: 'url' })
    const base = loopbackBase(baseUrl)
    if (provider === 'openai') return await openAiOptions(base, signal)
    const speakers = json(
      await local(endpoint(base, '/speakers'), 'GET', MAX_JSON_BYTES, undefined, signal),
    )
    return { voices: parseVoicevoxSpeakers(speakers), models: [] }
  } catch (error) {
    cancelled?.throwIfAborted()
    // A server that accepts the connection but never answers is as good as not running.
    if (timeout.aborted) throw new SpeechRefusal({ code: 'offline' })
    throw error
  }
}
