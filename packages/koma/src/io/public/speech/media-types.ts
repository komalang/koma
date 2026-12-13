import type { SpeechSpeed, SpeechStepPart } from '../../../core/notes/speech-plan'

export type RehearsalMediaFormat = 'm4a' | 'mp4'

export interface MediaPage {
  page: number
  title: string
  steps: readonly SpeechStepPart[]
}

export interface MediaEncodeRequest {
  operation: 'encode-media'
  folder: string
  encoder: string
  format: RehearsalMediaFormat
  speed: SpeechSpeed
  pages: readonly MediaPage[]
}

/**
 * How far a media export has come (EXP-011): the audio generated section by section, then the
 * encoding, with the share of the output written once the encoder reports it.
 */
export type MediaProgress =
  | { stage: 'audio'; current: number; total: number }
  | { stage: 'encode'; fraction?: number }

export const mediaPngName = (index: number) => `page-${index}.png`
