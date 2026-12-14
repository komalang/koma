import { type SpeechSpeed, speechSeconds } from '../../../core/notes/speech-plan'
import { type TalkMoment, type TalkTiming, talkTiming } from '../../../core/notes/talk-plan'
import type { MediaPage } from './media-types'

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

/** The build stage of a page that a video frame shows (EXP-011). */
export interface MediaFrame {
  /** The page's place in the pages exported, not its page number. */
  index: number
  stage: number
}

const cueCount = ({ steps }: MediaPage) => steps.filter((step) => step.kind === 'step').length

/**
 * The build stages a video shows of a page, as Read Aloud in the presenter view does (PRS-011):
 * with cues, from none of its builds up to as many as its cues reach; without, all of them at once.
 */
export function pageStages(page: MediaPage): number[] {
  const builds = page.builds ?? 0
  const cues = cueCount(page)
  if (builds <= 0 || cues <= 0) return [builds]
  return Array.from({ length: Math.min(cues, builds) + 1 }, (_, stage) => stage)
}

/** Every frame a video needs, page by page in order: a frame's number is its place here. */
export const mediaFrames = (pages: readonly MediaPage[]): MediaFrame[] =>
  pages.flatMap((page, index) => pageStages(page).map((stage) => ({ index, stage })))

/** How long a frame is shown, in the timing's unit: from `start` up to `end`. */
export interface MediaClip {
  frame: number
  start: number
  end: number
}

/**
 * When each frame of the video is shown (EXP-011): a page from its turn, at its first stage, each
 * cue showing as many builds as its number and no more than the page has. A moment with no length
 * is left out, and a frame shown twice in a row is shown once for both.
 */
export function mediaClips(
  pages: readonly MediaPage[],
  timing: Pick<TalkTiming, 'pages' | 'steps'>,
): MediaClip[] {
  const clips: MediaClip[] = []
  const show = (frame: number, start: number, end: number) => {
    if (start >= end) return
    const last = clips.at(-1)
    if (last?.frame === frame && last.end === start) last.end = end
    else clips.push({ frame, start, end })
  }
  let first = 0
  let next = 0
  for (const [index, page] of pages.entries()) {
    const stages = pageStages(page)
    // The timing lists every cue of the talk in order, so the page's own are the next ones.
    const cues = timing.steps.slice(next, next + cueCount(page))
    next += cues.length
    const shown = timing.pages[index]
    if (shown) {
      // A cued page's stages count from none, so a stage is also its frame's place in the page.
      let stage = 0
      let at = shown.start
      if (stages.length > 1)
        for (const cue of cues) {
          show(first + stage, at, cue.at)
          stage = Math.max(stage, Math.min(cue.cue, stages.length - 1))
          at = Math.max(at, cue.at)
        }
      show(first + stage, at, shown.end)
    }
    first += stages.length
  }
  return clips
}
