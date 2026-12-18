import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  parseOpenAiModels,
  parseOpenAiVoices,
  parseSayVoices,
  parseVoicevoxSpeakers,
  speechOptions,
} from './discovery'
import { runSpeech, speechError } from './service'

/** The arguments each run of `say` was given; it answers with a fixed voice list. */
const sayCalls = vi.hoisted((): string[][] => [])

vi.mock('node:child_process', async (load) => ({
  ...(await load<typeof import('node:child_process')>()),
  execFile(
    command: string,
    args: string[],
    _options: unknown,
    done: (error: Error | null, stdout: string) => void,
  ) {
    if (command !== '/usr/bin/say') throw new Error('Unexpected process')
    sayCalls.push(args)
    queueMicrotask(() =>
      done(null, 'Kyoko               ja_JP    # こんにちは、私の名前はKyokoです。\n'),
    )
  },
}))

const closers: (() => Promise<void>)[] = []
afterEach(async () => {
  for (const close of closers.splice(0)) await close()
})

async function server(routes: Record<string, unknown>, seen: string[] = []) {
  const fixture = createServer((request: IncomingMessage, response: ServerResponse) => {
    seen.push(request.url ?? '')
    const path = request.url ?? ''
    if (!(path in routes)) return response.writeHead(404).end()
    response.setHeader('Content-Type', 'application/json')
    response.end(JSON.stringify(routes[path]))
  })
  await new Promise<void>((resolve) => fixture.listen(0, '127.0.0.1', resolve))
  const address = fixture.address()
  if (!address || typeof address === 'string') throw new Error('Fixture has no port')
  const close = () =>
    new Promise<void>((resolve) => {
      if (!fixture.listening) return resolve()
      fixture.close(() => resolve())
      fixture.closeAllConnections()
    })
  closers.push(close)
  return { url: `http://127.0.0.1:${address.port}`, close }
}

describe('SET-006: speech option discovery', () => {
  it('reads names with spaces and brackets and their locale from say -v ?', () => {
    const listing = [
      'Albert              en_US    # Hello! My name is Albert.',
      'Eddy (English (UK)) en_GB    # Hello! My name is Eddy.',
      'Kyoko               ja_JP    # こんにちは、私の名前はKyokoです。',
      'Kyoko               ja_JP    # duplicate',
      'Grandma (中文（台灣）) zh_TW    # 你好',
      'no locale here',
      '',
    ].join('\n')
    expect(parseSayVoices(listing)).toEqual([
      { id: 'Albert', name: 'Albert', detail: 'en_US' },
      { id: 'Eddy (English (UK))', name: 'Eddy (English (UK))', detail: 'en_GB' },
      { id: 'Kyoko', name: 'Kyoko', detail: 'ja_JP' },
      { id: 'Grandma (中文（台灣）)', name: 'Grandma (中文（台灣）)', detail: 'zh_TW' },
    ])
  })

  it('lists every VOICEVOX style by its ID and skips malformed speakers', () => {
    expect(
      parseVoicevoxSpeakers([
        {
          name: 'ずんだもん',
          styles: [
            { id: 3, name: 'ノーマル' },
            { id: 1, name: 'あまあま' },
            { id: -1, name: 'negative' },
            { id: 2.5, name: 'fraction' },
            { id: 4 },
          ],
        },
        { name: '', styles: [{ id: 9, name: 'nameless' }] },
        { name: 'No styles' },
        null,
      ]),
    ).toEqual([
      { id: '3', name: 'ずんだもん', detail: 'ノーマル' },
      { id: '1', name: 'ずんだもん', detail: 'あまあま' },
    ])
    expect(() => parseVoicevoxSpeakers({ speakers: [] })).toThrow('settings')
  })

  it('reads OpenAI-compatible models and the voice shapes servers use', () => {
    expect(
      parseOpenAiModels({ data: [{ id: 'tts-a' }, { id: 'tts-a' }, { id: 3 }, { id: 'tts-b' }] }),
    ).toEqual(['tts-a', 'tts-b'])
    expect(parseOpenAiModels({ models: ['x'] })).toEqual([])
    expect(parseOpenAiModels(null)).toEqual([])
    expect(parseOpenAiVoices(['alloy', 'echo'])).toEqual([
      { id: 'alloy', name: 'alloy' },
      { id: 'echo', name: 'echo' },
    ])
    expect(
      parseOpenAiVoices({ voices: [{ id: 'ja-male', name: 'Japanese male' }, 'alloy'] }),
    ).toEqual([
      { id: 'ja-male', name: 'Japanese male' },
      { id: 'alloy', name: 'alloy' },
    ])
    expect(parseOpenAiVoices({ data: [{ voice_id: 'v1' }, {}, 7] })).toEqual([
      { id: 'v1', name: 'v1' },
    ])
    expect(parseOpenAiVoices({ error: 'none' })).toEqual([])
  })

  it('asks a VOICEVOX server for /speakers through the speech worker', async () => {
    const seen: string[] = []
    const engine = await server(
      { '/speakers': [{ name: 'ずんだもん', styles: [{ id: 3, name: 'ノーマル' }] }] },
      seen,
    )
    expect(
      await runSpeech(
        { operation: 'options', provider: 'voicevox', baseUrl: engine.url },
        {
          config: '/nonexistent',
          cache: '/nonexistent',
        },
      ),
    ).toEqual({ voices: [{ id: '3', name: 'ずんだもん', detail: 'ノーマル' }], models: [] })
    expect(seen).toEqual(['/speakers'])
  })

  it('reads models and voices from an OpenAI-compatible server, without voices when it has none', async () => {
    const seen: string[] = []
    const full = await server(
      {
        '/v1/models': { data: [{ id: 'Irodori-TTS-v5-Small' }] },
        '/audio/voices': { voices: ['presentation-ja-male'] },
      },
      seen,
    )
    expect(await speechOptions('openai', full.url)).toEqual({
      models: ['Irodori-TTS-v5-Small'],
      voices: [{ id: 'presentation-ja-male', name: 'presentation-ja-male' }],
    })
    // /v1/audio/voices is tried first; a 404 there falls back to /audio/voices.
    expect(seen).toEqual(['/v1/models', '/v1/audio/voices', '/audio/voices'])

    const plain = await server({ '/v1/models': { data: [{ id: 'tts' }] } })
    expect(await speechOptions('openai', `${plain.url}/v1/`)).toEqual({
      models: ['tts'],
      voices: [],
    })
  })

  it('reports an unreachable server as offline and a missing models list by its status', async () => {
    const gone = await server({})
    expect(await speechOptions('openai', gone.url).catch(speechError)).toEqual({
      code: 'http',
      status: 404,
    })
    await gone.close()
    expect(await speechOptions('voicevox', gone.url).catch(speechError)).toEqual({
      code: 'offline',
    })
  })

  it('reaches only loopback servers, as the speech settings accept them', async () => {
    for (const baseUrl of [
      '',
      'http://example.test:50021',
      'http://192.168.1.2:50021',
      'http://someone@127.0.0.1:50021',
      'http://127.0.0.1:50021/?q=1',
      'file:///etc/passwd',
      `http://127.0.0.1/${'x'.repeat(2048)}`,
    ])
      expect(await speechOptions('voicevox', baseUrl).catch(speechError)).toEqual({ code: 'url' })
  })

  it.runIf(process.platform === 'darwin')(
    'lists macOS voices by running say -v ? without a shell',
    async () => {
      expect(await speechOptions('system', '')).toEqual({
        voices: [{ id: 'Kyoko', name: 'Kyoko', detail: 'ja_JP' }],
        models: [],
      })
      expect(sayCalls).toEqual([['-v', '?']])
    },
  )
})
