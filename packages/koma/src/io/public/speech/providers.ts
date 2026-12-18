import { spawn } from 'node:child_process'
import { mkdtemp, readFile, rm, stat } from 'node:fs/promises'
import { request as httpRequest, type IncomingMessage } from 'node:http'
import { request as httpsRequest } from 'node:https'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { SpeechPart } from '../../../core/notes/speech-plan'
import type { SpeechError, SpeechSettings } from './contracts'
import { MAX_WAVE_BYTES, speechWave, wavSeconds } from './wave'

const ENGINE_TIMEOUT = 120_000
export const MAX_JSON_BYTES = 2 * 1024 * 1024

export class SpeechRefusal extends Error {
  constructor(readonly reason: SpeechError) {
    super(reason.code)
  }
}

function fail(code: SpeechError['code']): never {
  throw new SpeechRefusal({ code })
}

export function loopbackBase(base: string): URL {
  let url: URL
  try {
    url = new URL(base.trim())
  } catch {
    return fail('url')
  }
  if (
    !['http:', 'https:'].includes(url.protocol) ||
    !['127.0.0.1', '[::1]', 'localhost'].includes(url.hostname) ||
    url.username ||
    url.password ||
    url.search ||
    url.hash
  )
    return fail('url')
  return url
}

export function endpoint(base: URL, path: string, params?: Record<string, string>) {
  const target = new URL(base)
  const prefix = base.pathname.replace(/\/+$/, '')
  target.pathname = prefix + path
  if (params) target.search = new URLSearchParams(params).toString()
  return target
}

async function dataOf(response: IncomingMessage, maximum: number) {
  if ((response.statusCode ?? 0) < 200 || (response.statusCode ?? 0) >= 300) {
    response.destroy()
    throw new SpeechRefusal({
      code: 'http',
      ...(response.statusCode ? { status: response.statusCode } : {}),
    })
  }
  let bytes = 0
  const data: Buffer[] = []
  for await (const chunk of response as AsyncIterable<Buffer>) {
    bytes += chunk.length
    if (bytes > maximum) return fail('limit')
    data.push(chunk)
  }
  return Buffer.concat(data)
}

function engineSignal(cancelled?: AbortSignal) {
  const timeout = AbortSignal.timeout(ENGINE_TIMEOUT)
  return cancelled ? AbortSignal.any([cancelled, timeout]) : timeout
}

export async function local(
  url: URL,
  method: 'GET' | 'POST',
  maximum: number,
  payload?: unknown,
  cancelled?: AbortSignal,
) {
  const addresses =
    url.hostname === 'localhost' ? ['127.0.0.1', '::1'] : [url.hostname.replace(/^\[|\]$/g, '')]
  const body = payload === undefined ? undefined : Buffer.from(JSON.stringify(payload))
  // Built-in clients use only these numeric addresses. No proxy, DNS, configured agent or redirect.
  const client = url.protocol === 'https:' ? httpsRequest : httpRequest
  const signal = engineSignal(cancelled)
  for (const hostname of addresses) {
    try {
      return await new Promise<Buffer>((resolve, reject) => {
        const request = client(
          {
            method,
            hostname,
            ...(url.hostname === 'localhost' ? { servername: 'localhost' } : {}),
            port: url.port,
            path: url.pathname + url.search,
            agent: false,
            signal,
            headers: {
              Host: url.host,
              ...(body
                ? { 'Content-Type': 'application/json', 'Content-Length': body.length }
                : {}),
            },
          },
          (response) => {
            void dataOf(response, maximum).then(resolve, reject)
          },
        )
        request.once('error', reject)
        request.once('socket', (socket) => {
          if (!socket.connecting) return
          const timer = setTimeout(() => request.destroy(new Error('offline')), 4_000)
          const clear = () => clearTimeout(timer)
          socket.once('connect', clear)
          socket.once('close', clear)
        })
        request.end(body)
      })
    } catch (error) {
      cancelled?.throwIfAborted()
      if (error instanceof SpeechRefusal) throw error
    }
  }
  return fail('offline')
}

function asJson(data: Buffer): unknown {
  try {
    return JSON.parse(data.toString('utf8'))
  } catch {
    return fail('invalid-audio')
  }
}

async function styleId(base: URL, voice: string, cancelled?: AbortSignal): Promise<string> {
  if (/^\d+$/.test(voice)) return voice
  const speakers = asJson(
    await local(endpoint(base, '/speakers'), 'GET', MAX_JSON_BYTES, undefined, cancelled),
  )
  if (!Array.isArray(speakers)) return fail('invalid-audio')
  const options = speakers.flatMap((speaker) => {
    if (typeof speaker?.name !== 'string' || !Array.isArray(speaker.styles)) return []
    const name: string = speaker.name
    return speaker.styles.flatMap((style: unknown) => {
      if (
        typeof style !== 'object' ||
        style === null ||
        !('id' in style) ||
        !Number.isSafeInteger(style.id) ||
        !('name' in style) ||
        typeof style.name !== 'string'
      )
        return []
      return [{ id: String(style.id), name, style: style.name }]
    })
  })
  const matching = options.filter(
    (item) => voice === `${item.name} / ${item.style}` || voice === item.name,
  )
  const choice =
    matching.length === 1 ? matching[0] : matching.find((item) => item.style === 'ノーマル')
  return choice?.id ?? fail('settings')
}

/** The parts as `say` reads them in one run, which starts slowly: pauses are its own commands. */
function systemScript(parts: readonly SpeechPart[]) {
  return parts
    .map(({ text, pause = 0 }, index) => {
      // Prevent macOS embedded speech commands in authored text.
      const said = text.replaceAll('[[', '[ [').replaceAll(']]', '] ]')
      const silence = index + 1 < parts.length ? Math.round(pause * 1000) : 0
      return silence ? `${said} [[slnc ${silence}]] ` : `${said} `
    })
    .join('')
    .trim()
}

async function systemVoice(
  parts: readonly SpeechPart[],
  voice: string,
  cancelled?: AbortSignal,
): Promise<Buffer> {
  if (process.platform !== 'darwin') return fail('system')
  const folder = await mkdtemp(join(tmpdir(), 'komadocs-speech-'))
  try {
    const output = join(folder, 'audio.wav')
    await new Promise<void>((resolve, reject) => {
      const args = ['-o', output, '--file-format=WAVE', '--data-format=LEI16@24000', '-f', '-']
      if (voice) args.push('-v', voice)
      const child = spawn('/usr/bin/say', args, {
        stdio: ['pipe', 'ignore', 'ignore'],
        signal: engineSignal(cancelled),
      })
      let failure: unknown
      child.once('error', (error) => {
        failure = error
      })
      child.stdin.once('error', (error) => {
        failure = error
      })
      // Wait for the owned say child to close before taking its temporary directory away.
      child.once('close', (status) =>
        status === 0 && !failure ? resolve() : reject(failure ?? new Error('say')),
      )
      // Keep the input off argv.
      child.stdin.end(systemScript(parts))
    })
    if ((await stat(output)).size > MAX_WAVE_BYTES) return fail('limit')
    return await readFile(output)
  } catch (error) {
    throw error instanceof SpeechRefusal ? error : new SpeechRefusal({ code: 'system' })
  } finally {
    await rm(folder, { recursive: true, force: true })
  }
}

/** Create a local server's provider for a single generation. The Voicevox speaker lookup is shared across spans. */
function voiceProvider(settings: SpeechSettings, cancelled?: AbortSignal) {
  const { provider, baseUrl, voice, model } = settings
  if (!baseUrl || !voice || (provider === 'openai' && !model)) return fail('settings')
  const base = loopbackBase(baseUrl)
  if (provider === 'openai') {
    const suffix = base.pathname.replace(/\/+$/, '').endsWith('/v1')
      ? '/audio/speech'
      : '/v1/audio/speech'
    return (input: string) =>
      local(
        endpoint(base, suffix),
        'POST',
        MAX_WAVE_BYTES,
        {
          model,
          voice,
          input,
          speed: 1,
          response_format: 'wav',
        },
        cancelled,
      )
  }
  let speakerId: Promise<string> | undefined
  return async (text: string) => {
    speakerId ??= styleId(base, voice, cancelled)
    const speaker = await speakerId
    const query = asJson(
      await local(
        endpoint(base, '/audio_query', { speaker, text }),
        'POST',
        MAX_JSON_BYTES,
        undefined,
        cancelled,
      ),
    )
    if (typeof query !== 'object' || query === null || Array.isArray(query))
      return fail('invalid-audio')
    return local(
      endpoint(base, '/synthesis', { speaker }),
      'POST',
      MAX_WAVE_BYTES,
      query,
      cancelled,
    )
  }
}

/** The parts spoken with their pauses, at standard speed; nothing for no parts. */
export async function speak(
  parts: readonly SpeechPart[],
  settings: SpeechSettings,
  cancelled?: AbortSignal,
) {
  cancelled?.throwIfAborted()
  if (!parts.length) return undefined
  if (settings.provider !== 'system')
    return speechWave(parts, voiceProvider(settings, cancelled), cancelled)
  const wav = await systemVoice(parts, settings.voice, cancelled)
  cancelled?.throwIfAborted()
  wavSeconds(wav)
  return wav
}
