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

export const mediaPngName = (index: number) => `page-${index}.png`
