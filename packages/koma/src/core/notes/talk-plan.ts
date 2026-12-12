import { SPEECH_PAUSE, type SpeechPart, type SpeechStepPart } from './speech-plan'

/** A page of the talk as it is read: skipped pages are left out before this (PRS-011). */
export interface TalkPage {
  /** The one-based page number in the deck. */
  page: number
  steps: readonly SpeechStepPart[]
}

/**
 * One moment of the talk, in order (PRS-011). A section is what is said between two advances: the
 * unit that is synthesized, kept and played, so one changed section leaves the others as they are.
 */
export type TalkMoment =
  | { kind: 'page'; page: number }
  | { kind: 'step'; page: number; cue: number }
  | { kind: 'pause'; seconds: number }
  | { kind: 'section'; page: number; parts: SpeechPart[] }

/** The sections of a page: what is said between its advances. */
export const pageSections = (steps: readonly SpeechStepPart[]) =>
  steps.flatMap((step) => (step.kind === 'speak' ? [step.parts] : []))

/** A page's own moments, its pauses at the page turns included. */
export function planPage(
  { page, steps }: TalkPage,
  { first, last }: { first: boolean; last: boolean },
): TalkMoment[] {
  const moments: TalkMoment[] = [{ kind: 'page', page }]
  const pause = (seconds = 0) => {
    if (seconds) moments.push({ kind: 'pause', seconds })
  }
  const spoken = steps.some((step) => step.kind === 'speak')
  // The listener looks at a slide just turned to before it is spoken about.
  if (spoken && !first) pause(SPEECH_PAUSE.arrive)
  let cue = 0
  for (const step of steps) {
    if (step.kind === 'speak') {
      moments.push({ kind: 'section', page, parts: step.parts })
      continue
    }
    pause(step.before)
    moments.push({ kind: 'step', page, cue: ++cue })
    pause(step.after)
  }
  if (!spoken) pause(SPEECH_PAUSE.silent)
  else if (!last) pause(SPEECH_PAUSE.leave)
  return moments
}

/**
 * The whole talk: the plan that Read Aloud in the presenter view and the audio export share, so
 * that both use the same audio and advance at the same places (PRS-011, EXP-011).
 */
export function planTalk(pages: readonly TalkPage[]): TalkMoment[] {
  return pages.flatMap((page, index) =>
    planPage(page, { first: index === 0, last: index === pages.length - 1 }),
  )
}

export interface TalkTiming {
  length: number
  pages: { page: number; start: number; end: number }[]
  steps: { page: number; cue: number; at: number }[]
  /** Each section in order, with the silence before it starts. */
  sections: { start: number; end: number }[]
}

/** Lays the plan out in time, in whatever unit the lengths are given: seconds, or samples. */
export function talkTiming(
  plan: readonly TalkMoment[],
  length: {
    pause: (seconds: number) => number
    section: (index: number, parts: SpeechPart[]) => number
  },
): TalkTiming {
  const timing: TalkTiming = { length: 0, pages: [], steps: [], sections: [] }
  let at = 0
  for (const moment of plan) {
    if (moment.kind === 'pause') at += length.pause(moment.seconds)
    else if (moment.kind === 'step') timing.steps.push({ page: moment.page, cue: moment.cue, at })
    else if (moment.kind === 'section') {
      const start = at
      at += length.section(timing.sections.length, moment.parts)
      timing.sections.push({ start, end: at })
    } else timing.pages.push({ page: moment.page, start: at, end: at })
    const page = timing.pages.at(-1)
    if (page) page.end = at
  }
  timing.length = at
  return timing
}

/** A page's seconds of speech, the pauses at its cues included and those at its turns not. */
export function pageSeconds(
  steps: readonly SpeechStepPart[],
  section: (parts: SpeechPart[]) => number | undefined,
): number | undefined {
  let total = 0
  for (const step of steps) {
    const seconds =
      step.kind === 'speak' ? section(step.parts) : (step.before ?? 0) + (step.after ?? 0)
    if (seconds === undefined) return undefined
    total += seconds
  }
  return total
}
