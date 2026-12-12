import { planSpeech, planSpeechSteps } from '../../notes/speech-plan'
import type { Slide } from '../deck-types'

const noteRows = (slide: Slide) =>
  slide.content.notes.map(({ body }) => ({ body: slide.content.text.slice(body.from, body.to) }))

/** Read the speaker's page as authored, leaving out what is not said (LANG-004). */
export function pageSpeech(slide: Slide) {
  return planSpeech(noteRows(slide))
}

/** Spoken chunks and `[[>]]` step-advance cues of a page in reading order (LANG-004, PRS-011). */
export function pageSpeechSteps(slide: Slide) {
  return planSpeechSteps(noteRows(slide))
}
