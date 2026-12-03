import { type SpeechSpeed, speechSeconds } from '../../../core/notes/speech-plan'

export const MEDIA_SAMPLE_RATE = 48_000
const GAP_SECONDS = 0.8

export interface MediaChapter {
  start: number
  voiceEnd: number
  end: number
}

/** Measure the transformed audio in samples. Move the last gap onto a quiet final chapter. */
export function mediaTimeline(voiceSamples: readonly number[], rate: SpeechSpeed): MediaChapter[] {
  let cursor = 0
  const gap = Math.round(speechSeconds(GAP_SECONDS, rate) * MEDIA_SAMPLE_RATE)
  const chapters = voiceSamples.map((length, index) => {
    const start = cursor
    const voiceEnd = start + length
    cursor = voiceEnd + (index + 1 < voiceSamples.length ? gap : 0)
    return { start, voiceEnd, end: cursor }
  })
  const penultimate = chapters.at(-2)
  const last = chapters.at(-1)
  if (last && penultimate && last.start === last.end) {
    const boundary =
      penultimate.voiceEnd + (penultimate.start === penultimate.voiceEnd ? Math.floor(gap / 2) : 0)
    penultimate.end = boundary
    last.start = boundary
    last.voiceEnd = boundary
  }
  return chapters
}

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
