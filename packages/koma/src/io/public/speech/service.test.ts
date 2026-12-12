import { EventEmitter } from 'node:events'
import { chmod, mkdir, mkdtemp, readdir, rm, stat, utimes, writeFile } from 'node:fs/promises'
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { PassThrough } from 'node:stream'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { DEFAULT_SPEECH_SETTINGS, type SpeechSettings } from './contracts'
import { runSpeech, speechError } from './service'
import { speechDirectories } from './storage'

/** What each run of `say` was given to read. */
const scripts = vi.hoisted((): string[] => [])
const pcm = vi.hoisted(() => (seconds: number) => {
  const rate = 24_000
  const length = Math.round(seconds * rate) * 2
  const wav = Buffer.alloc(length + 44)
  wav.write('RIFF')
  wav.writeUInt32LE(length + 36, 4)
  wav.write('WAVEfmt ', 8)
  wav.writeUInt32LE(16, 16)
  wav.writeUInt16LE(1, 20)
  wav.writeUInt16LE(1, 22)
  wav.writeUInt32LE(rate, 24)
  wav.writeUInt32LE(rate * 2, 28)
  wav.writeUInt16LE(2, 32)
  wav.writeUInt16LE(16, 34)
  wav.write('data', 36)
  wav.writeUInt32LE(length, 40)
  return wav
})

vi.mock('node:child_process', async (load) => ({
  ...(await load<typeof import('node:child_process')>()),
  spawn(command: string, args: string[]) {
    if (command !== '/usr/bin/say') throw new Error('Unexpected process')
    const stdin = new PassThrough()
    const child = Object.assign(new EventEmitter(), { stdin })
    const script: Buffer[] = []
    stdin.on('data', (chunk: Buffer) => script.push(chunk))
    stdin.once('end', async () => {
      scripts.push(Buffer.concat(script).toString('utf8'))
      const output = args[args.indexOf('-o') + 1]
      if (!output) return child.emit('close', 1)
      await writeFile(output, pcm(0.25))
      child.emit('close', 0)
    })
    return child
  },
}))

const cleanup: (() => Promise<unknown>)[] = []
afterEach(async () => {
  for (const run of cleanup.splice(0).reverse()) await run()
})

async function folders() {
  const root = await mkdtemp(join(tmpdir(), 'koma-test-speech-'))
  cleanup.push(() => rm(root, { recursive: true, force: true }))
  return { config: join(root, 'config'), cache: join(root, 'cache') }
}

async function fixture(handler?: (req: IncomingMessage, res: ServerResponse) => void) {
  const server = createServer(handler)
  await new Promise<void>((resolve, reject) => {
    server.once('error', reject)
    server.listen(0, '127.0.0.1', resolve)
  })
  const address = server.address()
  if (!address || typeof address === 'string') throw new Error('Fixture has no port')
  const close = () =>
    new Promise<void>((resolve, reject) => {
      if (!server.listening) return resolve()
      server.close((error) => (error ? reject(error) : resolve()))
      server.closeAllConnections()
    })
  cleanup.push(close)
  return { url: `http://127.0.0.1:${address.port}`, close }
}

async function body(request: IncomingMessage): Promise<unknown> {
  const chunks: Buffer[] = []
  for await (const chunk of request as AsyncIterable<Buffer>) chunks.push(chunk)
  return JSON.parse(Buffer.concat(chunks).toString('utf8'))
}

describe('PRS-011, SET-006: local TTS, standard WAV and cache', () => {
  it("MCP-012: file-mode configuration lives in koma's own macOS folders, not the app's", () => {
    expect(speechDirectories().config).toMatch(/Library\/Application Support\/koma$/)
    expect(speechDirectories().cache).toMatch(/Library\/Caches\/koma\/speech-v1$/)
  })

  it('uses the OpenAI WAV contract and reuses content-addressed audio across pages', async () => {
    const seen: unknown[] = []
    const server = await fixture((req, res) => {
      void body(req).then((input) => {
        seen.push({ url: req.url, input })
        res.end(pcm(0.25))
      })
    })
    const dirs = await folders()
    const settings: SpeechSettings = {
      provider: 'openai',
      baseUrl: server.url,
      model: 'mock-model',
      voice: 'mock-voice',
    }
    expect(await runSpeech({ operation: 'settings' }, dirs)).toEqual(DEFAULT_SPEECH_SETTINGS)
    await runSpeech({ operation: 'configure', settings }, dirs)
    const parts = [{ text: 'Start.' }, { text: 'Continue.' }]
    expect(await runSpeech({ operation: 'cached', parts }, dirs)).toBeNull()
    const first = await runSpeech({ operation: 'synthesize', parts }, dirs)
    expect(first).toMatchObject({ seconds: 0.5, engine: 'openai', voice: 'mock-voice' })
    expect(seen).toEqual(
      ['Start.', 'Continue.'].map((input) => ({
        url: '/v1/audio/speech',
        input: {
          input,
          model: 'mock-model',
          voice: 'mock-voice',
          speed: 1,
          response_format: 'wav',
        },
      })),
    )
    expect(await runSpeech({ operation: 'cached', parts }, dirs)).toMatchObject({ seconds: 0.5 })
    expect(
      await runSpeech(
        { operation: 'measure', pages: [parts, [{ text: 'Another page' }], []] },
        dirs,
      ),
    ).toMatchObject([{ seconds: 0.5 }, { seconds: 0.25 }, { seconds: 0 }])
    expect(seen).toHaveLength(3)
    await runSpeech({ operation: 'configure', settings: { ...settings, voice: 'different' } }, dirs)
    expect(await runSpeech({ operation: 'cached', parts }, dirs)).toBeNull()
    await runSpeech({ operation: 'synthesize', parts }, dirs)
    expect(seen).toHaveLength(5)
    expect(await runSpeech({ operation: 'settings' }, dirs)).toMatchObject({ voice: 'different' })
  })

  it('resolves a local Japanese style and forwards its query unmodified to synthesis', async () => {
    const query = { accent_phrases: [{ pause_mora: null }], speedScale: 1 }
    const seen: string[] = []
    const server = await fixture((req, res) => {
      const url = new URL(req.url ?? '/', 'http://127.0.0.1')
      seen.push(url.pathname)
      if (url.pathname === '/speakers') {
        res.end(JSON.stringify([{ name: '架空話者', styles: [{ name: '落ち着き', id: 9917 }] }]))
      } else if (
        url.pathname === '/audio_query' &&
        url.searchParams.get('speaker') === '9917' &&
        url.searchParams.get('text') === 'こんにちは。' &&
        req.method === 'POST'
      ) {
        res.end(JSON.stringify(query))
      } else if (
        url.pathname === '/synthesis' &&
        url.searchParams.get('speaker') === '9917' &&
        req.method === 'POST'
      ) {
        void body(req).then((value) => {
          if (JSON.stringify(value) !== JSON.stringify(query)) res.statusCode = 422
          res.end(pcm(0.4))
        })
      } else {
        res.statusCode = 404
        res.end()
      }
    })
    expect(
      await runSpeech(
        {
          operation: 'test',
          text: 'こんにちは。',
          settings: {
            provider: 'voicevox',
            baseUrl: server.url,
            model: '',
            voice: '架空話者 / 落ち着き',
          },
        },
        await folders(),
      ),
    ).toMatchObject({ seconds: 0.4 })
    expect(seen).toEqual(['/speakers', '/audio_query', '/synthesis'])
  })

  it('rejects remote endpoints, never follows a redirect, and bounds invalid WAV', async () => {
    let redirected = 0
    const target = await fixture((_req, res) => {
      redirected++
      res.end()
    })
    const redirect = await fixture((_req, res) => {
      res.writeHead(302, { location: target.url }).end()
    })
    const invalid = await fixture((_req, res) => res.end('No audio'))
    const dirs = await folders()
    const settings: SpeechSettings = {
      provider: 'openai',
      baseUrl: 'https://example.test',
      model: 'mock',
      voice: 'mock',
    }
    const test = (baseUrl: string) =>
      runSpeech(
        { operation: 'test', text: 'Sample.', settings: { ...settings, baseUrl } },
        dirs,
      ).catch(speechError)
    expect(await test(settings.baseUrl)).toEqual({ code: 'url' })
    expect(await test(redirect.url)).toEqual({ code: 'http', status: 302 })
    expect(await test(invalid.url)).toEqual({ code: 'invalid-audio' })
    expect(redirected).toBe(0)
  })

  it.runIf(process.platform === 'darwin')(
    'falls back to the system provider when loopback is offline and reports test failure',
    async () => {
      const server = await fixture()
      await server.close()
      const dirs = await folders()
      const settings: SpeechSettings = {
        provider: 'openai',
        baseUrl: server.url,
        model: 'mock',
        voice: 'mock',
      }
      await runSpeech({ operation: 'configure', settings }, dirs)
      expect(
        await runSpeech({ operation: 'test', settings, text: 'Read.' }, dirs).catch(speechError),
      ).toEqual({ code: 'offline' })
      expect(
        await runSpeech({ operation: 'synthesize', parts: [{ text: 'Read.' }] }, dirs),
      ).toMatchObject({ seconds: 0.25, engine: 'system', fallback: 'offline' })
    },
  )
})

it('PRS-011: cancels a measured page at the HTTP provider and leaves no published cache', async () => {
  let enter = () => {}
  let close = () => {}
  const entered = new Promise<void>((resolve) => {
    enter = resolve
  })
  const ended = new Promise<void>((resolve) => {
    close = resolve
  })
  const server = await fixture((request, response) => {
    response.once('close', close)
    request.resume()
    void request.once('end', enter)
  })
  const dirs = await folders()
  await runSpeech(
    {
      operation: 'configure',
      settings: {
        provider: 'openai',
        baseUrl: server.url,
        model: 'mock-model',
        voice: 'mock-voice',
      },
    },
    dirs,
  )
  const parts = [{ text: 'The unfinished sample' }]
  const controller = new AbortController()
  const result = runSpeech(
    { operation: 'measure', pages: [parts, [{ text: 'Another page' }]] },
    dirs,
    controller.signal,
  )
  const stopped = expect(result).rejects.toMatchObject({ name: 'AbortError' })
  await entered
  controller.abort()
  await stopped
  await ended
  expect(await runSpeech({ operation: 'cached', parts }, dirs)).toBeNull()
})

it('PRS-011: a server speaks each part, and the pause between two is silence in the samples', async () => {
  const server = await fixture((req, res) => {
    req.resume()
    req.once('end', () => res.end(pcm(0.25).fill(7, 44)))
  })
  const dirs = await folders()
  const settings: SpeechSettings = {
    provider: 'openai',
    baseUrl: server.url,
    model: 'mock-model',
    voice: 'mock-voice',
  }
  await runSpeech({ operation: 'configure', settings }, dirs)
  const parts = [{ text: 'One.', pause: 0.7 }, { text: 'Two.' }]
  const audio = await runSpeech({ operation: 'synthesize', parts }, dirs)
  if (!audio || typeof audio !== 'object' || !('wav' in audio)) throw new Error('No audio')
  expect(audio.seconds).toBeCloseTo(1.2, 6)
  const samples = Buffer.from(audio.wav, 'base64').subarray(44)
  const silent = samples.subarray(12_000, 12_000 + 33_600)
  expect(silent.every((byte) => byte === 0)).toBe(true)
  expect([samples[11_999], samples[45_600]]).toEqual([7, 7])
  // Another pause is other audio.
  const other = [{ text: 'One.', pause: 0.3 }, { text: 'Two.' }]
  expect(await runSpeech({ operation: 'cached', parts: other }, dirs)).toBeNull()
  for (const pause of [-1, 11, Number.NaN])
    expect(
      await runSpeech({ operation: 'cached', parts: [{ text: 'One.', pause }] }, dirs).catch(
        speechError,
      ),
    ).toEqual({ code: 'settings' })
})

it.runIf(process.platform === 'darwin')(
  'PRS-011: the system voice reads a page in one run, with only its own pauses as commands',
  async () => {
    scripts.length = 0
    const parts = [{ text: 'One [[slnc 9000]].', pause: 0.7 }, { text: 'Two.' }, { text: 'Three.' }]
    await runSpeech({ operation: 'synthesize', parts }, await folders())
    expect(scripts).toEqual(['One [ [slnc 9000] ]. [[slnc 700]] Two. Three.'])
  },
)

// These synthesize with the macOS system voice, which exists only on a Mac (Linux CI skips them).
describe.runIf(process.platform === 'darwin')('PRS-011, SET-006: cache limit and clearing', () => {
  const wavs = async (folder: string) =>
    (await readdir(folder)).filter((name) => name.endsWith('.wav'))

  it('PRS-011: a cache hit stays while the least recently used audio goes over the limit', async () => {
    const dirs = await folders()
    const voice = join(dirs.cache, 'system')
    const page = (text: string) => [{ text }]
    for (const [text, age] of [
      ['First page', 300],
      ['Second page', 200],
      ['Third page', 100],
    ] as const) {
      const before = new Set(await wavs(voice).catch(() => []))
      await runSpeech({ operation: 'synthesize', parts: page(text) }, dirs)
      const [name] = (await wavs(voice)).filter((entry) => !before.has(entry))
      if (!name) throw new Error('No cached WAV')
      const when = new Date(Date.now() - age * 1000)
      await utimes(join(voice, name), when, when)
    }
    await writeFile(join(voice, '.in-progress.tmp'), Buffer.alloc(16))
    // A hit marks the oldest page as just used.
    expect(await runSpeech({ operation: 'cached', parts: page('First page') }, dirs)).not.toBeNull()
    const size = (await stat(join(voice, (await wavs(voice))[0] ?? ''))).size
    await runSpeech(
      { operation: 'synthesize', parts: page('Fourth page') },
      { ...dirs, cacheLimit: 3 * size + 100 },
    )
    const cached = async (text: string) =>
      (await runSpeech({ operation: 'cached', parts: page(text) }, dirs)) !== null
    expect(await cached('First page')).toBe(true)
    expect(await cached('Second page')).toBe(false)
    expect(await cached('Third page')).toBe(false)
    expect(await cached('Fourth page')).toBe(true)
    expect(await readdir(voice)).toContain('.in-progress.tmp')
  })

  it('PRS-011: a failed cleanup never fails synthesis or measurement', async () => {
    const dirs = await folders()
    const locked = join(dirs.cache, 'locked')
    await mkdir(locked, { recursive: true })
    await writeFile(join(locked, 'old.wav'), Buffer.alloc(4096))
    await chmod(locked, 0o500)
    cleanup.push(() => chmod(locked, 0o700))
    const limited = { ...dirs, cacheLimit: 1024 }
    expect(
      await runSpeech({ operation: 'synthesize', parts: [{ text: 'Kept going' }] }, limited),
    ).toMatchObject({ seconds: 0.25, engine: 'system' })
    expect(
      await runSpeech({ operation: 'measure', pages: [[{ text: 'Still measured' }]] }, limited),
    ).toMatchObject([{ seconds: 0.25 }])
    expect(await readdir(locked)).toEqual(['old.wav'])
  })

  it('SET-006: clearing the cache removes its WAVs and keeps speech.json', async () => {
    const dirs = await folders()
    const shared = { ...dirs, config: dirs.cache }
    expect(await runSpeech({ operation: 'cache-size' }, shared)).toBe(0)
    await runSpeech(
      {
        operation: 'configure',
        settings: { ...DEFAULT_SPEECH_SETTINGS, voice: 'Kyoko' },
      },
      shared,
    )
    await runSpeech({ operation: 'synthesize', parts: [{ text: 'Cached once' }] }, shared)
    expect(await runSpeech({ operation: 'cache-size' }, shared)).toBeGreaterThan(0)
    expect(await runSpeech({ operation: 'clear-cache' }, shared)).toBe(0)
    expect(await runSpeech({ operation: 'cache-size' }, shared)).toBe(0)
    expect(await readdir(dirs.cache)).toContain('speech.json')
    expect(await runSpeech({ operation: 'settings' }, shared)).toMatchObject({
      voice: 'Kyoko',
    })
  })
})
