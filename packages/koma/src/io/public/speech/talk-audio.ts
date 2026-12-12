import { readFile, stat } from 'node:fs/promises'
import { join } from 'node:path'
import type { SpeechPart } from '../../../core/notes/speech-plan'
import {
  planTalk,
  type TalkMoment,
  type TalkPage,
  type TalkTiming,
  talkTiming,
} from '../../../core/notes/talk-plan'
import { MAX_MEASURE_PAGES, type SpeechMeasurement, type TalkRequest } from './contracts'
import { SpeechRefusal } from './providers'
import { runSpeech, speechCacheEntry, speechHash } from './service'
import {
  atomicSpeechFile,
  readSpeechSettings,
  type SpeechDirectories,
  touchSpeechCache,
} from './storage'

const MAX_PAUSE = 10

/** A talk whose audio is all generated: what each section lasts, and when each advance comes. */
interface TalkRecord {
  version: 1
  sections: SpeechMeasurement[]
  /** The size of each file of audio: one made again may differ. */
  bytes: number[]
  /** At standard speed, in seconds. */
  timing: TalkTiming
}

const validPause = (value: unknown) =>
  value === undefined || (typeof value === 'number' && value >= 0 && value <= MAX_PAUSE)

const validPage = (value: unknown) => {
  const row = value as Partial<TalkPage> | null
  return (
    Number.isSafeInteger(row?.page) &&
    (row?.page ?? 0) > 0 &&
    Array.isArray(row?.steps) &&
    // The words of a section are checked where they are synthesized.
    row.steps.every((step) =>
      step?.kind === 'speak'
        ? Array.isArray(step.parts)
        : step?.kind === 'step' && validPause(step.before) && validPause(step.after),
    )
  )
}

/** The plan of pages that came from outside, or a refusal. */
export function checkedTalk(pages: unknown): TalkMoment[] {
  if (!Array.isArray(pages) || pages.length > MAX_MEASURE_PAGES)
    throw new SpeechRefusal({ code: 'limit' })
  if (!pages.every(validPage)) throw new SpeechRefusal({ code: 'settings' })
  return planTalk(pages)
}

export const talkSections = (plan: readonly TalkMoment[]): SpeechPart[][] =>
  plan.flatMap((moment) => (moment.kind === 'section' ? [moment.parts] : []))

const sizes = (wavs: readonly string[]) =>
  Promise.all(wavs.map(async (wav) => (await stat(wav)).size))

const sameSizes = (kept: readonly number[], now: readonly number[]) =>
  kept.length === now.length && kept.every((size, index) => size === now[index])

async function readRecord(path: string, wavs: readonly string[]) {
  try {
    const record = JSON.parse(await readFile(path, 'utf8')) as TalkRecord
    if (record.version !== 1) return undefined
    if (!sameSizes(record.bytes, await sizes(wavs))) return undefined
    await Promise.all([path, ...wavs].map(touchSpeechCache))
    return record
  } catch {
    return undefined
  }
}

/**
 * What the cache holds of a talk, section by section in reading order, generating nothing
 * (PRS-011). Once it holds all of it, the talk's timing is kept beside the audio.
 */
export async function talkAudio(
  request: TalkRequest,
  dirs: SpeechDirectories,
  signal?: AbortSignal,
): Promise<{ sections: (SpeechMeasurement | null)[]; timing?: TalkTiming }> {
  const plan = checkedTalk(request.pages)
  const settings = await readSpeechSettings(dirs.config)
  const sections = talkSections(plan)
  const entries = sections.map((parts) => speechCacheEntry(parts, settings, dirs.cache))
  const wavs = [...new Set(entries.map(({ path }) => path))]
  const folder = join(dirs.cache, 'talks')
  const name = `${speechHash([plan, entries.map(({ path }) => path)])}.talk.json`
  const kept = await readRecord(join(folder, name), wavs)
  if (kept?.sections.length === sections.length)
    return { sections: kept.sections, timing: kept.timing }
  const found: (SpeechMeasurement | null)[] = []
  for (const parts of sections) {
    signal?.throwIfAborted()
    found.push(
      (await runSpeech({ operation: 'cached', parts }, dirs, signal)) as SpeechMeasurement | null,
    )
  }
  const whole = found.filter((one) => one !== null)
  if (!whole.length || whole.length !== found.length) return { sections: found }
  const timing = talkTiming(plan, {
    pause: (seconds) => seconds,
    section: (index) => whole[index]?.seconds ?? 0,
  })
  try {
    const record: TalkRecord = { version: 1, sections: whole, bytes: await sizes(wavs), timing }
    await atomicSpeechFile(folder, name, JSON.stringify(record), signal)
  } catch {
    // The timing is worked out again the next time.
  }
  signal?.throwIfAborted()
  return { sections: whole, timing }
}
