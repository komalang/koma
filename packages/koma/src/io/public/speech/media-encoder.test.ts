import { execFileSync, spawnSync } from 'node:child_process'
import { EventEmitter } from 'node:events'
import { mkdir, mkdtemp, rm, stat, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { PassThrough } from 'node:stream'
import { expect, it, vi } from 'vitest'
import { SPEECH_SPEEDS } from '../../../core/notes/speech-plan'
import { planTalk } from '../../../core/notes/talk-plan'
import { encodeMedia, progressSeconds } from './media-encoder'
import { ffMetadata, MEDIA_SAMPLE_RATE, mediaTiming } from './media-timeline'
import type { MediaProgress } from './media-types'

/** A fictional system voice: a page's spoken text lasts as many tenths of a second as it has words. */
const silentWave = (seconds: number) => {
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
}

vi.mock('node:child_process', async (load) => {
  const real = await load<typeof import('node:child_process')>()
  return {
    ...real,
    spawn(command: string, args: string[], options: object) {
      if (command !== '/usr/bin/say') return real.spawn(command, args, options)
      const stdin = new PassThrough()
      const child = Object.assign(new EventEmitter(), { stdin })
      const chunks: Buffer[] = []
      stdin.on('data', (chunk: Buffer) => chunks.push(chunk))
      stdin.once('end', async () => {
        const output = args[args.indexOf('-o') + 1]
        if (!output) return child.emit('close', 1)
        const words = Buffer.concat(chunks).toString('utf8').trim().split(/\s+/).length
        await writeFile(output, silentWave(words / 10))
        child.emit('close', 0)
      })
      return child
    },
  }
})

it.each(SPEECH_SPEEDS)(
  'EXP-011: sample-exact timeline at speed %s includes the scaled pauses as pages turn',
  (speed) => {
    const samples = (seconds: number) => Math.round((seconds * MEDIA_SAMPLE_RATE) / speed)
    const plan = planTalk([
      {
        page: 1,
        steps: [
          { kind: 'speak', parts: [{ text: 'Before.' }] },
          { kind: 'step', before: 0.7 },
          { kind: 'speak', parts: [{ text: 'After.' }] },
        ],
      },
      { page: 3, steps: [] },
      { page: 4, steps: [{ kind: 'speak', parts: [{ text: 'Thanks.' }] }] },
    ])
    const lengths = [1.25, 0.5, 2.75].map(samples)
    const timing = mediaTiming(plan, lengths, speed)
    const chapters = timing.pages
    // The step advances where its cue stands, between the two sections.
    const at = samples(1.25) + samples(0.7)
    expect(timing.steps).toEqual([{ page: 1, cue: 1, at }])
    const turn = at + samples(0.5) + samples(0.6)
    // A page without speech is shown for two seconds.
    const next = turn + samples(2)
    const voice = next + samples(0.9)
    const end = voice + samples(2.75)
    expect(chapters).toEqual([
      { page: 1, start: 0, end: turn },
      { page: 3, start: turn, end: next },
      { page: 4, start: next, end },
    ])
    expect(timing.sections).toEqual([
      { start: 0, end: samples(1.25) },
      { start: at, end: at + samples(0.5) },
      { start: voice, end },
    ])
    expect(timing.length).toBe(end)
    expect(ffMetadata(chapters, ['p1 A=B', 'p3 A;B', 'p4 A\nB'])).toContain('title=p1 A\\=B')
  },
)

const hasEncoder = ['ffmpeg', 'ffprobe'].every(
  (binary) => spawnSync(binary, ['-version'], { stdio: 'ignore' }).status === 0,
)

it('EXP-011: reads the seconds written from the last out_time_us of an ffmpeg progress block', () => {
  expect(
    progressSeconds('frame=1\nout_time_us=1500000\nout_time_us=2250000\nprogress=continue\n'),
  ).toBe(2.25)
  expect(progressSeconds('out_time_us=N/A\nprogress=continue\n')).toBeUndefined()
  expect(progressSeconds('')).toBeUndefined()
})

it.runIf(hasEncoder).each(['m4a', 'mp4'] as const)(
  'EXP-011: writes a real chaptered %s from cached local audio',
  async (format) => {
    const root = await mkdtemp(join(tmpdir(), 'koma-test-media-'))
    try {
      const folder = join(root, 'media')
      const cache = join(root, 'cache')
      await mkdir(folder)
      const pages = [
        {
          page: 1,
          title: '架空 & Example',
          steps: [
            { kind: 'speak' as const, parts: [{ text: 'Three fictional words.' }] },
            { kind: 'step' as const, after: 0.7 },
            { kind: 'speak' as const, parts: [{ text: 'Then two.' }] },
          ],
        },
        {
          page: 3,
          title: 'Closing',
          steps: [{ kind: 'speak' as const, parts: [{ text: 'Thanks.' }] }],
        },
        { page: 4, title: 'No speaking notes', steps: [] },
      ]
      if (format === 'mp4') {
        for (const [index, color] of ['navy', 'orange', 'green'].entries()) {
          execFileSync('ffmpeg', [
            '-nostdin',
            '-loglevel',
            'error',
            '-f',
            'lavfi',
            '-i',
            `color=c=${color}:s=128x72`,
            '-frames:v',
            '1',
            '-threads',
            '1',
            join(folder, `page-${index}.png`),
          ])
        }
      }
      const heard: MediaProgress[] = []
      const result = await encodeMedia(
        {
          operation: 'encode-media',
          folder,
          encoder: 'ffmpeg',
          format,
          speed: 1.15,
          pages,
        },
        { config: join(root, 'settings'), cache },
        new AbortController().signal,
        (update) => heard.push(update),
      )
      expect(result.chapters).toBe(3)
      // Each section of audio, then the encoding, whose share written only grows (EXP-011).
      const generated = heard.filter((update) => update.stage === 'audio')
      expect(generated.map((update) => [update.current, update.total])).toEqual([
        [0, 3],
        [1, 3],
        [2, 3],
        [3, 3],
      ])
      const encode = heard.slice(generated.length)
      expect(encode[0]).toEqual({ stage: 'encode' })
      const shares = encode.flatMap((update) =>
        update.stage === 'encode' && update.fraction !== undefined ? [update.fraction] : [],
      )
      expect(shares.length).toBeGreaterThan(0)
      expect(shares).toEqual([...shares].sort((a, b) => a - b))
      expect(shares.at(-1)).toBeGreaterThan(0.9)
      expect(shares.at(-1)).toBeLessThanOrEqual(1)
      const file = join(folder, `output.${format}`)
      const info = JSON.parse(
        execFileSync(
          'ffprobe',
          [
            '-v',
            'error',
            '-show_entries',
            'stream=codec_name,duration,codec_type:chapter=start_time,end_time:chapter_tags=title',
            '-of',
            'json',
            file,
          ],
          { encoding: 'utf8' },
        ),
      ) as {
        streams: { codec_name: string; duration: string; codec_type: string }[]
        chapters: { start_time: string; end_time: string; tags: { title: string } }[]
      }
      const audio = info.streams.find(({ codec_type }) => codec_type === 'audio')
      expect(audio?.codec_name).toBe('aac')
      expect(Math.abs(Number(audio?.duration) - result.seconds)).toBeLessThan(0.003)
      if (format === 'mp4') {
        const video = info.streams.find(({ codec_type }) => codec_type === 'video')
        expect(video?.codec_name).toBe('h264')
        expect(Number(video?.duration)).toBeGreaterThan(result.seconds - 1 / 12)
      }
      expect(info.chapters.map(({ tags }) => tags.title)).toEqual([
        'p1 架空 & Example',
        'p3 Closing',
        'p4 No speaking notes',
      ])
      const lastHold = Number(info.chapters[2]?.end_time) - Number(info.chapters[2]?.start_time)
      expect(lastHold).toBeCloseTo(2 / 1.15, 2)
      if (format === 'mp4') {
        const rgb = execFileSync('ffmpeg', [
          '-v',
          'error',
          '-ss',
          String(result.seconds - 0.15),
          '-i',
          file,
          '-map',
          '0:v:0',
          '-frames:v',
          '1',
          '-vf',
          'scale=1:1,format=rgb24',
          '-f',
          'rawvideo',
          'pipe:1',
        ])
        expect(rgb.length).toBe(3)
        expect(rgb[1]).toBeGreaterThan((rgb[0] ?? 0) + 60)
        expect(rgb[1]).toBeGreaterThan((rgb[2] ?? 0) + 60)
      }
      expect((await stat(file)).size).toBeGreaterThan(128)
    } finally {
      await rm(root, { recursive: true, force: true })
    }
  },
)

const colorFrame = (color: string, file: string) =>
  execFileSync('ffmpeg', [
    '-nostdin',
    '-loglevel',
    'error',
    '-f',
    'lavfi',
    '-i',
    `color=c=${color}:s=128x72`,
    '-frames:v',
    '1',
    '-threads',
    '1',
    file,
  ])

/** The colour of the video at `seconds`, as the nearest of the frames' colours. */
const colorAt = (file: string, seconds: number) => {
  const rgb = execFileSync('ffmpeg', [
    '-v',
    'error',
    '-ss',
    String(seconds),
    '-i',
    file,
    '-map',
    '0:v:0',
    '-frames:v',
    '1',
    '-vf',
    'scale=1:1,format=rgb24',
    '-f',
    'rawvideo',
    'pipe:1',
  ])
  const colors = {
    navy: [0, 0, 128],
    orange: [255, 165, 0],
    green: [0, 128, 0],
    white: [255, 255, 255],
  }
  const distance = (to: number[]) =>
    to.reduce((sum, value, channel) => sum + (value - (rgb[channel] ?? 0)) ** 2, 0)
  return Object.entries(colors).sort(([, a], [, b]) => distance(a) - distance(b))[0]?.[0]
}

const steppedPages = [
  {
    page: 1,
    title: 'Builds',
    steps: [
      { kind: 'speak' as const, parts: [{ text: 'Three fictional words.' }] },
      { kind: 'step' as const, after: 0.7 },
      { kind: 'speak' as const, parts: [{ text: 'Then two.' }] },
      // One cue more than the page has builds: it shows nothing more.
      { kind: 'step' as const },
      { kind: 'speak' as const, parts: [{ text: 'End.' }] },
    ],
    builds: 1,
  },
  {
    page: 3,
    title: 'All at once',
    steps: [{ kind: 'speak' as const, parts: [{ text: 'Thanks.' }] }],
    builds: 2,
  },
  { page: 4, title: 'No speaking notes', steps: [] },
]

async function encodeStepped(
  root: string,
  pages: Parameters<typeof encodeMedia>[0]['pages'],
  colors: readonly string[],
) {
  const folder = join(root, 'media')
  await mkdir(folder, { recursive: true })
  for (const [index, color] of colors.entries())
    colorFrame(color, join(folder, `page-${index}.png`))
  const result = await encodeMedia(
    { operation: 'encode-media', folder, encoder: 'ffmpeg', format: 'mp4', speed: 1, pages },
    { config: join(root, 'settings'), cache: join(root, 'cache') },
    new AbortController().signal,
  )
  return { folder, result }
}

it.runIf(hasEncoder)(
  'EXP-011, PRS-011: a video shows each build from the cue that brings it in, one chapter a page',
  async () => {
    const root = await mkdtemp(join(tmpdir(), 'koma-test-media-steps-'))
    try {
      const { folder, result } = await encodeStepped(root, steppedPages, [
        'navy',
        'orange',
        'green',
        'white',
      ])
      expect(result.chapters).toBe(3)
      // The voice at the standard rate gives each section a tenth of a second a word.
      const timing = mediaTiming(
        planTalk(steppedPages),
        [0.3, 0.2, 0.1, 0.1].map((seconds) => Math.round(seconds * MEDIA_SAMPLE_RATE)),
        1,
      )
      const [cue] = timing.steps
      const [first, second, third] = timing.pages
      if (!cue || !first || !second || !third) throw new Error('Missing timing')
      const at = (samples: number) => samples / MEDIA_SAMPLE_RATE
      const file = join(folder, 'output.mp4')
      expect(colorAt(file, at(cue.at) - 0.15)).toBe('navy')
      expect(colorAt(file, at(cue.at) + 0.15)).toBe('orange')
      expect(colorAt(file, at(first.end) - 0.15)).toBe('orange')
      expect(colorAt(file, at(second.start) + 0.15)).toBe('green')
      expect(colorAt(file, at(third.end) - 0.15)).toBe('white')
      const info = JSON.parse(
        execFileSync(
          'ffprobe',
          [
            '-v',
            'error',
            '-show_entries',
            'chapter=start_time:chapter_tags=title',
            '-of',
            'json',
            file,
          ],
          { encoding: 'utf8' },
        ),
      ) as { chapters: { start_time: string; tags: { title: string } }[] }
      expect(info.chapters.map(({ tags }) => tags.title)).toEqual([
        'p1 Builds',
        'p3 All at once',
        'p4 No speaking notes',
      ])
      expect(Number(info.chapters[1]?.start_time)).toBeCloseTo(at(second.start), 2)
    } finally {
      await rm(root, { recursive: true, force: true })
    }
  },
)

it.runIf(hasEncoder)(
  'EXP-011: refuses a video missing a build frame before generating audio',
  async () => {
    const root = await mkdtemp(join(tmpdir(), 'koma-test-media-missing-'))
    try {
      // The first page's second stage is never drawn.
      await expect(encodeStepped(root, steppedPages, ['navy'])).rejects.toMatchObject({
        code: 'frames',
      })
      await expect(stat(join(root, 'media', 'speech.pcm'))).rejects.toThrow()
    } finally {
      await rm(root, { recursive: true, force: true })
    }
  },
)

it.each([-1, 1.5, Number.NaN, '2'])(
  'EXP-011: refuses a page whose builds are %s',
  async (builds) => {
    await expect(
      encodeMedia(
        {
          operation: 'encode-media',
          folder: tmpdir(),
          encoder: 'ffmpeg',
          format: 'mp4',
          speed: 1,
          pages: [{ page: 1, title: '', steps: [], builds: builds as number }],
        },
        { config: tmpdir(), cache: tmpdir() },
        new AbortController().signal,
      ),
    ).rejects.toMatchObject({ reason: { code: 'settings' } })
  },
)

it('EXP-011: refuses a video of more frames than one export stages', async () => {
  const steps = [
    ...Array.from({ length: 4096 }, () => ({ kind: 'step' as const })),
    { kind: 'speak' as const, parts: [{ text: 'Long.' }] },
  ]
  await expect(
    encodeMedia(
      {
        operation: 'encode-media',
        folder: tmpdir(),
        encoder: 'ffmpeg',
        format: 'mp4',
        speed: 1,
        pages: [{ page: 1, title: '', steps, builds: 4096 }],
      },
      { config: tmpdir(), cache: tmpdir() },
      new AbortController().signal,
    ),
  ).rejects.toMatchObject({ reason: { code: 'limit' } })
})
