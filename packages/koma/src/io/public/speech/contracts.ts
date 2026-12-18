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

/** One voice a provider offers: a macOS voice, a VOICEVOX style or an OpenAI-compatible voice (SET-006). */
export interface SpeechVoice {
  /** The value kept as `SpeechSettings.voice`: the voice name, or a VOICEVOX style ID. */
  id: string
  name: string
  /** The voice's locale such as `ja_JP`, or the VOICEVOX style name. */
  detail?: string
}

/** What a provider offers, read from macOS or the loopback server (SET-006). */
export interface SpeechOptions {
  voices: SpeechVoice[]
  models: string[]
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
  | { operation: 'options'; provider: SpeechSettings['provider']; baseUrl: string }
  | { operation: 'cache-size' }
  | { operation: 'clear-cache' }

/** What the cache holds of a whole talk (PRS-011). */
export interface TalkRequest {
  operation: 'talk'
  pages: readonly TalkPage[]
}
