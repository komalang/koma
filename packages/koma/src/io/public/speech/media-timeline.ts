import { type SpeechSpeed, speechSeconds } from '../../../core/notes/speech-plan'
import { type TalkMoment, talkTiming } from '../../../core/notes/talk-plan'

export const MEDIA_SAMPLE_RATE = 48_000

export interface MediaChapter {
  start: number
  end: number
}

/** The talk's plan laid out in samples of the transformed audio, its pauses at the rate. */
export const mediaTiming = (
  plan: readonly TalkMoment[],
  sectionSamples: readonly number[],
  rate: SpeechSpeed,
) =>
  talkTiming(plan, {
    pause: (seconds) => Math.round(speechSeconds(seconds, rate) * MEDIA_SAMPLE_RATE),
    section: (index) => sectionSamples[index] ?? 0,
  })

function escapeMetadata(title: string) {
  return title
    .replace(/\s+/gu, ' ')
    .trim()
    .replace(/[\\=;#]/g, '\\$&')
}

export function ffMetadata(chapters: readonly MediaChapter[], titles: readonly string[]) {
  return (
    ';FFMETADATA1\n' +
    chapters
      .map(
        ({ start, end }, index) =>
          `[CHAPTER]\nTIMEBASE=1/${MEDIA_SAMPLE_RATE}\nSTART=${start}\nEND=${end}\ntitle=${escapeMetadata(titles[index] ?? '')}\n`,
      )
      .join('')
  )
}
