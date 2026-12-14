import type { SpeechSpeed, SpeechStepPart } from '../../../core/notes/speech-plan'

export type RehearsalMediaFormat = 'm4a' | 'mp4'

export interface MediaPage {
  page: number
  title: string
  steps: readonly SpeechStepPart[]
  /** How many builds the page steps through (FMT-016, CODE-004); none when left out. */
  builds?: number
}

/** The most pages, and frames of their build stages, one export takes (EXP-011). */
export const MAX_MEDIA_PAGES = 512
export const MAX_MEDIA_FRAMES = 4096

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

/** The staged picture of a video frame, numbered as `mediaFrames` lays them out. */
export const mediaPngName = (frame: number) => `page-${frame}.png`
