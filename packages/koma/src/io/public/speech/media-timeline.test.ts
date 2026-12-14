import { describe, expect, it } from 'vitest'
import { SPEECH_SPEEDS } from '../../../core/notes/speech-plan'
import { planTalk } from '../../../core/notes/talk-plan'
import {
  MEDIA_SAMPLE_RATE,
  mediaClips,
  mediaFrames,
  mediaTiming,
  pageStages,
} from './media-timeline'
import type { MediaPage } from './media-types'

const speak = (text: string) => ({ kind: 'speak' as const, parts: [{ text }] })
const cue = (pause: { before?: number; after?: number } = {}) => ({
  kind: 'step' as const,
  ...pause,
})

/** Lays pages out with each section a second long at the standard rate, in samples. */
const laid = (pages: readonly MediaPage[], speed: (typeof SPEECH_SPEEDS)[number] = 1) => {
  const plan = planTalk(pages)
  const sections = plan.filter((moment) => moment.kind === 'section').length
  return mediaTiming(plan, Array(sections).fill(MEDIA_SAMPLE_RATE), speed)
}

describe('EXP-011, PRS-011: video frames follow the cues of Read Aloud', () => {
  it('stages a cued page from none of its builds up to as many as its cues reach', () => {
    const steps = [speak('A'), cue(), speak('B'), cue(), speak('C')]
    expect(pageStages({ page: 1, title: '', steps, builds: 3 })).toEqual([0, 1, 2])
    // Extra cues show nothing past the last build.
    expect(pageStages({ page: 1, title: '', steps, builds: 1 })).toEqual([0, 1])
    // A page without cues shows every build at once; one without builds, its only stage.
    expect(pageStages({ page: 1, title: '', steps: [speak('A')], builds: 4 })).toEqual([4])
    expect(pageStages({ page: 1, title: '', steps })).toEqual([0])
  })

  it('numbers the frames page by page, in the order they are staged', () => {
    expect(
      mediaFrames([
        { page: 2, title: '', steps: [speak('A'), cue(), speak('B')], builds: 2 },
        { page: 5, title: '', steps: [speak('C')], builds: 2 },
        { page: 6, title: '', steps: [] },
      ]),
    ).toEqual([
      { index: 0, stage: 0 },
      { index: 0, stage: 1 },
      { index: 1, stage: 2 },
      { index: 2, stage: 0 },
    ])
  })

  it.each(SPEECH_SPEEDS)('switches frames exactly where the cues stand, at speed %s', (speed) => {
    const pages: MediaPage[] = [
      {
        page: 1,
        title: '',
        steps: [cue(), speak('A'), cue({ before: 0.5 }), speak('B')],
        builds: 3,
      },
      { page: 3, title: '', steps: [speak('C')], builds: 2 },
      { page: 4, title: '', steps: [speak('D'), cue(), cue(), speak('E')], builds: 1 },
    ]
    const timing = laid(pages, speed)
    const [first, second, third] = timing.pages
    const [leading, step, cued, extra] = timing.steps
    if (!first || !second || !third || !leading || !step || !cued || !extra)
      throw new Error('Missing timing')
    // The talk opens on the leading cue; the next stands after a section and its pause at the rate.
    expect(leading.at).toBe(0)
    expect(step.at).toBe(MEDIA_SAMPLE_RATE + Math.round((0.5 * MEDIA_SAMPLE_RATE) / speed))
    expect(extra.at).toBe(cued.at)
    expect(mediaClips(pages, timing)).toEqual([
      // No frame lasts no time: the first build shows from the start.
      { frame: 1, start: 0, end: step.at },
      { frame: 2, start: step.at, end: first.end },
      // Uncued: every build at once, for the whole page.
      { frame: 3, start: second.start, end: second.end },
      { frame: 4, start: third.start, end: cued.at },
      // A cue past the page's one build keeps it as it is.
      { frame: 5, start: cued.at, end: third.end },
    ])
  })

  it('shows fewer cues than builds only as far as the cues reach', () => {
    const pages: MediaPage[] = [
      { page: 1, title: '', steps: [speak('A'), cue(), speak('B'), cue(), speak('C')], builds: 5 },
    ]
    const timing = laid(pages)
    const [one, two] = timing.steps
    expect(mediaFrames(pages)).toHaveLength(3)
    expect(mediaClips(pages, timing)).toEqual([
      { frame: 0, start: 0, end: one?.at },
      { frame: 1, start: one?.at, end: two?.at },
      { frame: 2, start: two?.at, end: timing.length },
    ])
  })

  it('leaves out moments with no length between two cues in a row', () => {
    const pages: MediaPage[] = [
      { page: 1, title: '', steps: [speak('A'), cue(), cue(), speak('B')], builds: 2 },
    ]
    const timing = laid(pages)
    const at = timing.steps[0]?.at
    expect(timing.steps[1]?.at).toBe(at)
    expect(mediaClips(pages, timing)).toEqual([
      { frame: 0, start: 0, end: at },
      { frame: 2, start: at, end: timing.length },
    ])
  })

  it('covers the whole talk without a gap, page after page', () => {
    const pages: MediaPage[] = [
      { page: 1, title: '', steps: [speak('A'), cue(), speak('B')], builds: 1 },
      { page: 2, title: '', steps: [], builds: 3 },
      { page: 3, title: '', steps: [cue(), speak('C')], builds: 2 },
    ]
    const timing = laid(pages, 1.15)
    const clips = mediaClips(pages, timing)
    expect(clips[0]?.start).toBe(0)
    expect(clips.at(-1)?.end).toBe(timing.length)
    for (const [index, clip] of clips.entries()) {
      expect(clip.end).toBeGreaterThan(clip.start)
      if (index > 0) expect(clip.start).toBe(clips[index - 1]?.end)
    }
    // A page turned to rests before its leading cue, so its first stage shows for that pause.
    expect(clips.map(({ frame }) => frame)).toEqual([0, 1, 2, 3, 4])
  })
})
