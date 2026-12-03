import { planSpeech } from '../../notes/speech-plan'
import type { Slide } from '../deck-types'

/** Read the speaker's page as authored, leaving out what is not said (LANG-004). */
export function pageSpeech(slide: Slide) {
  return planSpeech(
    slide.content.notes.map(({ body }) => ({ body: slide.content.text.slice(body.from, body.to) })),
  )
}
