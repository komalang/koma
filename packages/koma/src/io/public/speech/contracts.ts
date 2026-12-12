import type { SpeechPart } from '../../../core/notes/speech-plan'
import type { TalkPage } from '../../../core/notes/talk-plan'

export const MAX_MEASURE_PAGES = 512

export interface SpeechSettings {
  provider: 'system' | 'openai' | 'voicevox'
  baseUrl: string
  model: string
  voice: string
}

export const DEFAULT_SPEECH_SETTINGS: SpeechSettings = {
  provider: 'system',
  baseUrl: '',
  model: '',
  voice: '',
}

export interface SpeechMeasurement {
  key: string
  seconds: number
  engine: SpeechSettings['provider']
  voice: string
  fallback?: SpeechError['code']
}

export interface SpeechAudio extends SpeechMeasurement {
  wav: string
}

export interface SpeechError {
  code:
    | 'url'
    | 'settings'
    | 'offline'
    | 'http'
    | 'invalid-audio'
    | 'cancelled'
    | 'limit'
    | 'system'
    | 'internal'
  status?: number
}

export type SpeechRequest =
  | { operation: 'settings' }
  | { operation: 'configure'; settings: SpeechSettings }
  | { operation: 'synthesize'; parts: SpeechPart[] }
  | { operation: 'measure'; pages: SpeechPart[][] /** Replace the audio kept. */; fresh?: boolean }
  | { operation: 'cached'; parts: SpeechPart[] }
  | { operation: 'test'; text: string; settings: SpeechSettings }
  | { operation: 'cache-size' }
  | { operation: 'clear-cache' }

/** What the cache holds of a whole talk (PRS-011). */
export interface TalkRequest {
  operation: 'talk'
  pages: readonly TalkPage[]
}
