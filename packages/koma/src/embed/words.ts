import { type EmbedMessageKey, embedEn, embedJa } from './words-messages'

/** The embeds' languages (EMB-001), as the app's (I18N). */
export type Locale = 'en' | 'ja'

/** Values filled into an embed word's `{name}` markers. */
export type Values = Readonly<Record<string, string | number>>

const EMBED_MESSAGES = { en: embedEn, ja: embedJa } as const

/** An embed word in the given language (EMB-001, I18N), with `{name}` filled in. */
export const translateEmbed = (lang: Locale, key: EmbedMessageKey, values?: Values) =>
  EMBED_MESSAGES[lang][key].replace(/\{(\w+)\}/g, (marker, name: string) =>
    values && Object.hasOwn(values, name) ? String(values[name]) : marker,
  )
