import { execFile } from 'node:child_process'
import { createReadStream, createWriteStream } from 'node:fs'
import { appendFile, rm, stat, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { pipeline } from 'node:stream/promises'
import { promisify } from 'node:util'
import { SPEECH_SPEEDS, type SpeechPart } from '../../../core/notes/speech-plan'
import type { TalkTiming } from '../../../core/notes/talk-plan'
import {
  ffMetadata,
  MEDIA_SAMPLE_RATE,
  type MediaClip,
  mediaClips,
  mediaFrames,
  mediaTiming,
} from './media-timeline'
import {
  MAX_MEDIA_FRAMES,
  MAX_MEDIA_PAGES,
  type MediaEncodeRequest,
  type MediaProgress,
  mediaPngName,
} from './media-types'
import { SpeechRefusal } from './providers'
import { runSpeech } from './service'
import { atomicSpeechFile, readSpeechSettings, type SpeechDirectories } from './storage'
import { checkedTalk, talkSections } from './talk-audio'

const runFile = promisify(execFile)
const AUDIO_BIT_RATE = '96k'
const YUV_FRAME_RATE = 12

class MediaError extends Error {
  constructor(readonly code: 'encoder' | 'encode' | 'empty' | 'frames') {
    super(code)
  }
}

export function mediaError(error: unknown) {
  return error instanceof MediaError ? { code: error.code } : undefined
}

/** The seconds of output an `ffmpeg -progress` block reports, from its `out_time_us` line. */
export function progressSeconds(block: string): number | undefined {
  const found = [...block.matchAll(/^out_time_us=(\d+)\s*$/gm)].at(-1)
  return found ? Number(found[1]) / 1_000_000 : undefined
}

/**
 * Runs the encoder. With `written`, it reports the seconds of output written so far, read from
 * its own `-progress` lines on stdout.
 */
async function ffmpeg(
  request: MediaEncodeRequest,
  args: readonly string[],
  signal: AbortSignal,
  written?: (seconds: number) => void,
) {
  try {
    const run = runFile(
      request.encoder,
      [
        '-nostdin',
        '-hide_banner',
        '-loglevel',
        'error',
        ...(written ? ['-progress', 'pipe:1', '-nostats'] : []),
        ...args,
      ],
      {
        cwd: request.folder,
        signal,
        // About 300 bytes of progress every half second: room for hours of encoding.
        maxBuffer: written ? 16 * 1024 * 1024 : 128 * 1024,
      },
    )
    if (written) {
      let rest = ''
      run.child.stdout?.on('data', (chunk: Buffer | string) => {
        const text = rest + chunk.toString()
        const end = text.lastIndexOf('\n')
        rest = text.slice(end + 1)
        const seconds = progressSeconds(text.slice(0, end + 1))
        if (seconds !== undefined) written(seconds)
      })
    }
    return await run
  } catch (error) {
    signal.throwIfAborted()
    throw new MediaError((error as NodeJS.ErrnoException).code === 'ENOENT' ? 'encoder' : 'encode')
  }
}

/** The concat script that shows each frame for its clip: as long as its stage stays on screen. */
function videoScript(clips: readonly MediaClip[]) {
  const images = clips.map(({ frame, start, end }) => ({
    name: mediaPngName(frame),
    duration: (end - start) / MEDIA_SAMPLE_RATE,
  }))
  const last = images.at(-1)?.name
  if (!last) throw new MediaError('frames')
  return `ffconcat version 1.0\n${images
    .map(({ name, duration }) => `file '${name}'\nduration ${duration.toFixed(9)}\n`)
    .join('')}file '${last}'\n`
}

/** The same audio Read Aloud plays, section by section: what the cache holds is used as it is. */
async function sourceAudio(
  request: MediaEncodeRequest,
  sections: readonly (readonly SpeechPart[])[],
  dirs: SpeechDirectories,
  signal: AbortSignal,
  progress: (update: MediaProgress) => void,
) {
  const config = join(request.folder, 'voice')
  const settings = await readSpeechSettings(dirs.config)
  await atomicSpeechFile(config, 'speech.json', JSON.stringify(settings))
  const seconds: number[] = []
  if (request.format === 'mp4')
    for (const index of mediaFrames(request.pages).keys()) {
      const frame = await stat(join(request.folder, mediaPngName(index))).catch(() => undefined)
      if (!frame?.isFile() || frame.size === 0) throw new MediaError('frames')
    }
  progress({ stage: 'audio', current: 0, total: sections.length })
  for (const [index, parts] of sections.entries()) {
    signal.throwIfAborted()
    const result = await runSpeech(
      { operation: 'synthesize', parts: [...parts] },
      { ...dirs, config },
      signal,
    )
    if (typeof result !== 'object' || !result || !('wav' in result) || !('seconds' in result))
      throw new MediaError('encode')
    seconds.push(result.seconds)
    if (result.wav)
      await writeFile(
        join(request.folder, `speech-${index}.wav`),
        Buffer.from(result.wav, 'base64'),
        { mode: 0o600 },
      )
    progress({ stage: 'audio', current: index + 1, total: sections.length })
  }
  return seconds
}

async function tempoAudio(
  request: MediaEncodeRequest,
  seconds: readonly number[],
  signal: AbortSignal,
) {
  const counts: number[] = []
  for (const [index, length] of seconds.entries()) {
    signal.throwIfAborted()
    if (!length) {
      counts.push(0)
      continue
    }
    const input = `speech-${index}.wav`
    const segment = `segment-${index}.pcm`
    const tempo = request.speed === 1 ? [] : ['-af', `atempo=${request.speed}`]
    await ffmpeg(
      request,
      ['-i', input, ...tempo, '-ac', '1', '-ar', String(MEDIA_SAMPLE_RATE), '-f', 's16le', segment],
      signal,
    )
    const clip = join(request.folder, segment)
    const samples = (await stat(clip)).size / 2
    if (!Number.isSafeInteger(samples)) throw new MediaError('encode')
    if (samples === 0) {
      const silent = Math.max(1, Math.round((length * MEDIA_SAMPLE_RATE) / request.speed))
      await writeFile(clip, Buffer.alloc(silent * 2), { mode: 0o600 })
      counts.push(silent)
    } else counts.push(samples)
    await rm(join(request.folder, input))
  }
  return counts
}

async function joinAudio(request: MediaEncodeRequest, timing: TalkTiming, signal: AbortSignal) {
  const pcm = join(request.folder, 'speech.pcm')
  await writeFile(pcm, '', { mode: 0o600 })
  const silence = async (from: number, to: number) => {
    if (to > from) await appendFile(pcm, Buffer.alloc((to - from) * 2))
  }
  let written = 0
  for (const [index, { start, end }] of timing.sections.entries()) {
    signal.throwIfAborted()
    await silence(written, start)
    if (end > start) {
      const clip = join(request.folder, `segment-${index}.pcm`)
      await pipeline(createReadStream(clip), createWriteStream(pcm, { flags: 'a' }), { signal })
      await rm(clip)
    }
    written = end
  }
  await silence(written, timing.length)
}

/**
 * Called by the native worker after the document window has chosen the output file. `progress`
 * hears each section of audio generated, then the encoding and the share of it written.
 */
export async function encodeMedia(
  request: MediaEncodeRequest,
  dirs: SpeechDirectories,
  signal: AbortSignal,
  progress: (update: MediaProgress) => void = () => {},
) {
  if (
    !['m4a', 'mp4'].includes(request.format) ||
    !SPEECH_SPEEDS.includes(request.speed) ||
    !Array.isArray(request.pages) ||
    request.pages.length < 1 ||
    request.pages.length > MAX_MEDIA_PAGES
  )
    throw new SpeechRefusal({ code: 'limit' })
  for (const row of request.pages) {
    if (
      !Number.isSafeInteger(row?.page) ||
      row.page < 1 ||
      typeof row.title !== 'string' ||
      row.title.length > 300 ||
      (row.builds !== undefined && (!Number.isSafeInteger(row.builds) || row.builds < 0))
    )
      throw new SpeechRefusal({ code: 'settings' })
  }
  const plan = checkedTalk(request.pages)
  if (request.format === 'mp4' && mediaFrames(request.pages).length > MAX_MEDIA_FRAMES)
    throw new SpeechRefusal({ code: 'limit' })
  const sections = talkSections(plan)
  const seconds = await sourceAudio(request, sections, dirs, signal, progress)
  if (!seconds.some((time) => time > 0)) throw new MediaError('empty')
  progress({ stage: 'encode' })
  const samples = await tempoAudio(request, seconds, signal)
  const timing = mediaTiming(plan, samples, request.speed)
  const chapters = timing.pages
  await joinAudio(request, timing, signal)
  await writeFile(
    join(request.folder, 'chapters.txt'),
    ffMetadata(
      chapters,
      request.pages.map(({ page, title }) => `p${page}${title.trim() ? ` ${title}` : ''}`),
    ),
    { mode: 0o600 },
  )
  const duration = (chapters.at(-1)?.end ?? 0) / MEDIA_SAMPLE_RATE
  const written = (seconds: number) => {
    if (duration > 0)
      progress({ stage: 'encode', fraction: Math.max(0, Math.min(1, seconds / duration)) })
  }
  const input = ['-f', 's16le', '-ar', String(MEDIA_SAMPLE_RATE), '-ac', '1', '-i', 'speech.pcm']
  const audioOptions = ['-c:a', 'aac', '-b:a', AUDIO_BIT_RATE, '-movflags', '+faststart']
  if (request.format === 'm4a') {
    await ffmpeg(
      request,
      [
        ...input,
        '-i',
        'chapters.txt',
        '-map',
        '0:a',
        '-map_metadata',
        '1',
        '-map_chapters',
        '1',
        ...audioOptions,
        'output.m4a',
      ],
      signal,
      written,
    )
  } else {
    await writeFile(
      join(request.folder, 'slides.txt'),
      videoScript(mediaClips(request.pages, timing)),
      { mode: 0o600 },
    )
    await ffmpeg(
      request,
      [
        '-f',
        'concat',
        '-safe',
        '1',
        '-i',
        'slides.txt',
        ...input,
        '-i',
        'chapters.txt',
        '-map',
        '0:v',
        '-map',
        '1:a',
        '-map_metadata',
        '2',
        '-map_chapters',
        '2',
        '-vf',
        `scale=trunc(iw/2)*2:trunc(ih/2)*2,fps=${YUV_FRAME_RATE},tpad=stop_mode=clone:stop_duration=0.25`,
        '-c:v',
        'libx264',
        '-pix_fmt',
        'yuv420p',
        '-preset',
        'fast',
        '-crf',
        '28',
        '-t',
        String(duration),
        ...audioOptions,
        'output.mp4',
      ],
      signal,
      written,
    )
  }
  signal.throwIfAborted()
  return { seconds: duration, chapters: chapters.length }
}
