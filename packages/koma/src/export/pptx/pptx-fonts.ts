import { TEXT_FONT_FAMILIES } from '../../core/model/text-font-roles'

/**
 * The computers a PowerPoint file names its fonts for (ADR-0010): the slides are drawn in the
 * app's own Noto CJK faces, which PowerPoint does not have and the file does not carry, so the
 * file names the faces the computer that wrote it has. Elsewhere the names stay the drawn ones.
 */
export type OfficePlatform = 'mac' | 'windows' | 'other'

/** The computer this runs on, as far as PowerPoint's fonts go. */
export function officePlatform(
  navigator: { platform?: string; userAgent?: string } | undefined = globalThis.navigator,
): OfficePlatform {
  const said = `${navigator?.platform ?? ''} ${navigator?.userAgent ?? ''}`
  // An iPhone or iPad has the same Japanese faces as a Mac.
  if (/Mac|iPhone|iPad/i.test(said)) return 'mac'
  if (/\bWin(?:32|64|dows)?\b/.test(said)) return 'windows'
  return 'other'
}

/** One font slot as PowerPoint writes it: the face, and what it falls back on without it. */
interface Slot {
  typeface: string
  /** 34 a proportional sans, 18 a proportional serif, 49 a fixed-width face. */
  pitchFamily: number
  /** -128 Japanese (Shift JIS), 0 Western. */
  charset: number
}

/** The Latin and the East Asian slot a run's face is written in. */
export interface OfficeFaces {
  latin: Slot
  ea: Slot
}

const JAPANESE = -128
const WESTERN = 0
const SANS = 34
const SERIF = 18
const FIXED = 49

type Role = 'sans' | 'medium' | 'serif' | 'mono'

/** The bundled faces, by the names the slides draw them in (THM-001, THM-015). */
const BUNDLED: Readonly<Record<string, Role>> = {
  [TEXT_FONT_FAMILIES.sans.toLowerCase()]: 'sans',
  [`${TEXT_FONT_FAMILIES.sans} Medium`.toLowerCase()]: 'medium',
  [TEXT_FONT_FAMILIES.serif.toLowerCase()]: 'serif',
  [TEXT_FONT_FAMILIES.mono.toLowerCase()]: 'mono',
}

const japanese = (typeface: string, pitchFamily = SANS): Slot => ({
  typeface,
  pitchFamily,
  charset: JAPANESE,
})
const both = (slot: Slot): OfficeFaces => ({ latin: slot, ea: slot })

/**
 * What each bundled face is named on each computer: the system's own Japanese face of the same
 * kind, which every Mac and Windows computer has. Code keeps a fixed-width Latin face with the
 * system's Japanese sans for its Japanese.
 */
const SYSTEM_FACES: Readonly<Record<Exclude<OfficePlatform, 'other'>, Record<Role, OfficeFaces>>> =
  {
    mac: {
      sans: both(japanese('Hiragino Sans')),
      medium: both(japanese('Hiragino Sans W5')),
      serif: both(japanese('Hiragino Mincho ProN', SERIF)),
      mono: {
        latin: { typeface: 'Menlo', pitchFamily: FIXED, charset: WESTERN },
        ea: japanese('Hiragino Sans'),
      },
    },
    windows: {
      sans: both(japanese('Yu Gothic')),
      medium: both(japanese('Yu Gothic Medium')),
      serif: both(japanese('Yu Mincho', SERIF)),
      mono: {
        latin: { typeface: 'Consolas', pitchFamily: FIXED, charset: WESTERN },
        ea: japanese('MS Gothic', FIXED),
      },
    },
  }

/** The East Asian face for a run whose face has no Japanese, on each computer. */
const JAPANESE_SANS: Readonly<Record<OfficePlatform, string>> = {
  mac: 'Hiragino Sans',
  windows: 'Yu Gothic',
  other: TEXT_FONT_FAMILIES.sans,
}

/** Faces that hold Japanese, so a run set in one keeps it for its Japanese too. */
const HAS_JAPANESE =
  /\b(?:hiragino|yu ?gothic|yu ?mincho|meiryo|ms ?p?gothic|ms ?p?mincho|osaka|noto (?:sans|serif)(?: mono)? (?:cjk|jp)|source han|biz ud|toppan|klee|tsukushi|kyokasho|ipa(?:ex)?[gmp]?(?:gothic|mincho)?\b)|ヒラギノ|游|メイリオ|ＭＳ/i

/**
 * The faces PowerPoint is to set a run in, for the face the slide drew it in: a bundled face as
 * the computer's own Japanese face of its kind; any other face as written for its Latin, with a
 * Japanese face for its Japanese when it has none. The East Asian slot always says it is
 * Japanese, so a computer without the face falls back on a Japanese one, not on a face without
 * kana, which PowerPoint draws as empty boxes.
 */
export function officeFaces(face: string, platform: OfficePlatform): OfficeFaces {
  const role = BUNDLED[face.toLowerCase()]
  if (role) {
    if (platform !== 'other') return SYSTEM_FACES[platform][role]
    const pitch = role === 'serif' ? SERIF : role === 'mono' ? FIXED : SANS
    return both(japanese(face, pitch))
  }
  if (HAS_JAPANESE.test(face)) return both(japanese(face))
  return {
    latin: { typeface: face, pitchFamily: SANS, charset: WESTERN },
    ea: japanese(JAPANESE_SANS[platform]),
  }
}

const escaped = (text: string) =>
  text.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;')
const unescaped = (text: string) =>
  text
    .replace(/&quot;/g, '"')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&')

const slot = (tag: 'latin' | 'ea', { typeface, pitchFamily, charset }: Slot) =>
  `<a:${tag} typeface="${escaped(typeface)}" pitchFamily="${pitchFamily}" charset="${charset}"/>`

/** A font slot's element, with the face it names. */
const SLOT = /<a:(latin|ea|cs|buFont) typeface="([^"]*)"[^>]*\/>/g

/**
 * A part's XML with each run's faces as {@link officeFaces} names them. The library writes the
 * one face in all three slots, the East Asian one marked Chinese (GB 2312) and the complex-script
 * one Chinese (Big 5), or, in a table, all three Western; a computer without the face then sets
 * Japanese in a face without it. The complex-script slot is left to the theme, which has no
 * complex script to set. A theme's face (`+mn-lt` and the like) is kept.
 */
export function facesThatExist(xml: string, platform: OfficePlatform): string {
  return xml.replace(
    /(?:<a:(?:latin|ea|cs) typeface="[^"]*"[^>]*\/>)+|<a:buFont typeface="[^"]*"[^>]*\/>/g,
    (slots) => {
      const named = [...slots.matchAll(SLOT)]
      if (named.some(([, , typeface]) => typeface?.startsWith('+'))) return slots
      const bullet = named[0]?.[1] === 'buFont'
      const face = unescaped(named[0]?.[2] ?? '')
      if (!face) return slots
      const faces = officeFaces(face, platform)
      if (bullet) return `<a:buFont typeface="${escaped(faces.latin.typeface)}"/>`
      const tags = new Set(named.map(([, tag]) => tag))
      if (!tags.has('latin') && !tags.has('ea')) return slots
      // A face named for Latin alone also names the Japanese one, which would be the theme's.
      return `${tags.has('latin') ? slot('latin', faces.latin) : ''}${slot('ea', faces.ea)}`
    },
  )
}
