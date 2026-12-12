import { mkdtemp, readdir, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { buildDeck } from '../../../core/model/deck'
import { pageSpeechSteps } from '../../../core/model/speaker/page-speech'
import { planTalk } from '../../../core/notes/talk-plan'
import { encodeMedia } from './media-encoder'
import { runSpeech } from './service'
import { clearSpeechCache, type SpeechDirectories } from './storage'
import { checkedTalk, talkAudio, talkSections } from './talk-audio'

/** The words each synthesis was asked for, in order. */
const said = vi.hoisted((): string[] => [])
/** How long the next speech lasts, and whether the voice can be reached. */
const voice = vi.hoisted(() => ({ seconds: 1, offline: false }))

vi.mock('node:child_process', async (load) => ({
  ...(await load<typeof import('node:child_process')>()),
  // A fictional FFmpeg that fails: the encoder has asked for all its audio by then.
  execFile: (...args: unknown[]) =>
    (args.at(-1) as (error: Error) => void)(new Error('No encoder here.')),
}))
vi.mock('./providers', async (load) => {
  const real = await load<typeof import('./providers')>()
  return {
    ...real,
    /** Silence. */
    async speak(parts: { text: string }[]) {
      if (voice.offline) throw new real.SpeechRefusal({ code: 'offline' })
      const bytes = 48_000 * voice.seconds
      said.push(parts.map(({ text }) => text).join(' '))
      const wav = Buffer.alloc(bytes + 44)
      wav.write('RIFF')
      wav.writeUInt32LE(bytes + 36, 4)
      wav.write('WAVEfmt ', 8)
      wav.writeUInt32LE(16, 16)
      wav.writeUInt16LE(1, 20)
      wav.writeUInt16LE(1, 22)
      wav.writeUInt32LE(24_000, 24)
      wav.writeUInt32LE(48_000, 28)
      wav.writeUInt16LE(2, 32)
      wav.writeUInt16LE(16, 34)
      wav.write('data', 36)
      wav.writeUInt32LE(bytes, 40)
      return wav
    },
  }
})

const source = (middle: string) => `[title: Pools]
"""
First words. [[>]] ${middle} [[> chart]] Third words.
"""

+++

[title: Close]
"""
Thanks.
"""
`

const pagesOf = (middle: string) =>
  buildDeck(source(middle)).slides.map((slide, index) => ({
    page: index + 1,
    title: '',
    steps: pageSpeechSteps(slide),
  }))

let root = ''
let dirs: SpeechDirectories
beforeEach(async () => {
  said.length = 0
  Object.assign(voice, { seconds: 1, offline: false })
  root = await mkdtemp(join(tmpdir(), 'koma-test-talk-'))
  dirs = { config: join(root, 'config'), cache: join(root, 'cache') }
})
afterEach(() => rm(root, { recursive: true, force: true }))

const sectionsOf = (middle: string) => talkSections(planTalk(pagesOf(middle)))

async function generate(middle: string) {
  for (const parts of sectionsOf(middle))
    await runSpeech({ operation: 'measure', pages: [parts] }, dirs)
}

it('PRS-011, EXP-011: reading aloud and the export use the audio generated once for the talk', async () => {
  await generate('Second words.')
  expect(said).toEqual(['First words.', 'Second words.', 'Third words.', 'Thanks.'])
  for (const parts of sectionsOf('Second words.'))
    await runSpeech({ operation: 'synthesize', parts }, dirs)
  await expect(
    encodeMedia(
      {
        operation: 'encode-media',
        folder: root,
        encoder: 'ffmpeg',
        format: 'm4a',
        speed: 1,
        pages: pagesOf('Second words.'),
      },
      dirs,
      new AbortController().signal,
    ),
  ).rejects.toMatchObject({ code: 'encode' })
  expect(await readdir(root)).toEqual(expect.arrayContaining(['speech-0.wav', 'speech-3.wav']))
  expect(said).toHaveLength(4)
})

it('PRS-011: an edited section alone is generated again', async () => {
  await generate('Second words.')
  said.length = 0
  const held = await talkAudio({ operation: 'talk', pages: pagesOf('Changed words.') }, dirs)
  expect(held.sections.map((one) => one?.seconds)).toEqual([1, undefined, 1, 1])
  expect(held.timing).toBeUndefined()
  expect(said).toEqual([])
  await generate('Changed words.')
  expect(said).toEqual(['Changed words.'])
})

it('PRS-011: the timing of every advance is kept with the audio until the audio goes', async () => {
  const request = { operation: 'talk' as const, pages: pagesOf('Second words.') }
  await talkAudio(request, dirs)
  expect(await readdir(dirs.cache).catch(() => [])).toEqual([])
  await generate('Second words.')
  const kept = await talkAudio(request, dirs)
  expect(kept.timing?.steps).toEqual([
    { page: 1, cue: 1, at: 1 },
    { page: 1, cue: 2, at: 2 },
  ])
  expect(kept.timing?.pages[1]?.start).toBeCloseTo(3.6)
  expect(await readdir(join(dirs.cache, 'talks'))).toHaveLength(1)
  expect(await talkAudio(request, dirs)).toMatchObject(kept)
  await clearSpeechCache(dirs.cache)
  expect(await readdir(join(dirs.cache, 'talks'))).toEqual([])
  expect((await talkAudio(request, dirs)).sections).toEqual([null, null, null, null])
})

it('PRS-011: audio made again replaces what is kept, and the timing with it', async () => {
  const request = { operation: 'talk' as const, pages: pagesOf('Second words.') }
  await generate('Second words.')
  await talkAudio(request, dirs)
  const [first = [], second = []] = sectionsOf('Second words.')
  voice.seconds = 2
  const again = (parts: typeof first) =>
    runSpeech({ operation: 'measure', pages: [parts], fresh: true }, dirs)
  expect(await again(first)).toMatchObject([{ seconds: 2 }])
  expect(said.at(-1)).toBe('First words.')
  const kept = await talkAudio(request, dirs)
  expect(kept.sections.map((one) => one?.seconds)).toEqual([2, 1, 1, 1])
  expect(kept.timing?.steps.map(({ at }) => at)).toEqual([2, 3])
  // A voice out of reach replaces nothing, and no other takes its place.
  voice.offline = true
  await expect(again(second)).rejects.toMatchObject({ reason: { code: 'offline' } })
  expect((await talkAudio(request, dirs)).sections[1]?.seconds).toBe(1)
})

it('PRS-011: refuses a plan that is no talk', () => {
  const step = (value: unknown) => () => checkedTalk([{ page: 1, steps: [value] }])
  expect(step({ kind: 'step', before: -1 })).toThrow()
  expect(step({ kind: 'sing', parts: [] })).toThrow()
  expect(() => checkedTalk([{ page: 0, steps: [] }])).toThrow()
  expect(() => checkedTalk('talk')).toThrow()
})
