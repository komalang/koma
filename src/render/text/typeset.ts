/**
 * Small typesetting rules applied as text is drawn (THM-001). The source is never changed, so
 * the formatter, copying and search read what was written.
 *
 * - A number and its unit stay on one line: the space between them is drawn as a no-break space.
 * - An inline formula keeps the punctuation written against it: an opening bracket just before
 *   it and a closing bracket or comma-like mark just after it are drawn on the same line.
 */

/**
 * The units a number keeps beside it, in one place. Longest first, so `MHz` is not read as `M`.
 * Frequencies, times, levels, temperatures, lengths, powers and voltages that slides use, and %.
 */
export const KEPT_UNITS = [
  'GHz',
  'MHz',
  'kHz',
  'Hz',
  'dBm',
  'dB',
  'mK',
  'μK',
  'nK',
  'K',
  'ps',
  'ns',
  'μs',
  'us',
  'ms',
  's',
  'nm',
  'μm',
  'um',
  'mm',
  'cm',
  'km',
  'm',
  'mW',
  'μW',
  'kW',
  'W',
  'mV',
  'μV',
  'kV',
  'V',
  'mA',
  'μA',
  'A',
  'T',
  'mT',
  'Ω',
  'kΩ',
  '%',
  '°C',
].sort((a, b) => b.length - a.length)

const escaped = (unit: string) => unit.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/** A digit, one ordinary space, then a kept unit that is not the start of a longer word. */
const NUMBER_UNIT = new RegExp(
  `(\\d) (?=(?:${KEPT_UNITS.map(escaped).join('|')})(?![\\p{L}\\p{N}]))`,
  'gu',
)

/**
 * The Japanese counters a number keeps beside it, as in 「2 回」「3 本」「8 割」「2 倍」, in one place.
 * Longest first, so 「時間」 is not read as 「時」.
 */
const KEPT_COUNTERS = [
  '時間',
  'ページ',
  '回',
  '本',
  '割',
  '倍',
  '個',
  '枚',
  '人',
  '件',
  '年',
  '月',
  '日',
  '分',
  '秒',
  '度',
  '点',
  '台',
  '冊',
  '段',
  '桁',
  '章',
  '節',
  '歳',
].sort((a, b) => b.length - a.length)

/** A digit, then a space or nothing, then a counter. */
const NUMBER_COUNTER = new RegExp(`(\\d)( ?)(?=(?:${KEPT_COUNTERS.join('|')}))`, 'gu')

/**
 * `text` with the space between a number and its unit made a no-break space (U+00A0), and a
 * number kept with the Japanese counter after it: the space between them made a no-break space,
 * or a word joiner (U+2060) put between them when none is written.
 */
export function keepUnits(text: string): string {
  return text
    .replace(NUMBER_UNIT, '$1\u00a0')
    .replace(NUMBER_COUNTER, (_, digit: string, space: string) =>
      space ? `${digit}\u00a0` : `${digit}\u2060`,
    )
}

/** Kana or kanji: text written in Japanese. */
export const JAPANESE = /[\p{scx=Hiragana}\p{scx=Katakana}\p{scx=Han}]/u

/** A hyphen between two Latin letters, as in `heavy-hex`. */
const LATIN_HYPHEN = /(?<=\p{Script=Latin})-(?=\p{Script=Latin})/gu

/**
 * `text` with a word joiner (U+2060) after each hyphen inside a Latin word, so the word is not
 * broken there. In Japanese text a line may break anywhere, and a word cut at its hyphen reads
 * as two words; the word goes to the next line whole instead.
 */
export function keepHyphenated(text: string): string {
  return text.replace(LATIN_HYPHEN, '-\u2060')
}

/** Marks that open a bracketed span and so belong to what follows them. */
const OPENING = /[（(「『【［[〈《“‘]+$/u

/** Marks that close a span or a clause and so belong to what precedes them. */
const CLOSING = /^[、。，．,.;:：；！？!?）)」』】］\]〉》”’]+/u

/** The class of the span that keeps a formula with its punctuation (styled in `slide.css`). */
export const MATH_RUN = 'koma-math-run'

/**
 * The text before a formula split into what stays where it is and the opening marks that go
 * with the formula; and the text after it split into the closing marks that go with it and
 * the rest.
 */
export function splitOpening(text: string): [string, string] {
  const match = OPENING.exec(text)
  return match ? [text.slice(0, match.index), match[0]] : [text, '']
}

export function splitClosing(text: string): [string, string] {
  const match = CLOSING.exec(text)
  return match ? [match[0], text.slice(match[0].length)] : ['', text]
}

/** The most characters of kana the phrase before a formula takes. */
const PHRASE_MAX = 8

const words = new Intl.Segmenter('ja', { granularity: 'word' })

/** A segment of particles and other kana that only attaches to the word before it. */
const KANA_ONLY = /^[\p{Script=Hiragana}ー]+$/u

/**
 * The text before a formula split into what stays where it is and the one phrase (文節) just
 * before the formula, with any spaces between them, which goes with the formula so that a line
 * never ends with it (「約 $1.57\Delta$」). The phrase is the last word and the kana that follow
 * it; nothing goes when the text ends in a mark or is a single run of spaces.
 */
export function splitPhrase(text: string): [string, string] {
  const space = /[ \t\u00a0]*$/u.exec(text)?.[0] ?? ''
  const body = text.slice(0, text.length - space.length)
  const segments = [...words.segment(body)]
  let from = body.length
  for (let i = segments.length - 1; i >= 0; i--) {
    const segment = segments[i]
    if (!segment?.isWordLike) break
    // Kana alone run on without a word to end them: keep at most a phrase's length.
    if (from < body.length && body.length - segment.index > PHRASE_MAX) break
    from = segment.index
    if (!KANA_ONLY.test(segment.segment)) break
  }
  if (from === body.length) return [text, '']
  return [text.slice(0, from), text.slice(from)]
}

/** The fullwidth opening brackets whose empty first half is trimmed at a paragraph's start (THM-020). */
const TRIMMED_OPENING = '（「『【〔'

/** The fullwidth closing brackets whose empty second half is trimmed at a paragraph's end (THM-020). */
const TRIMMED_CLOSING = '）」』】〕'

/** Inline tags a paragraph's first or last character may sit inside and still be its own. */
const EDGE_TAG = /^<(?:em|strong|del|a|span class="(?:koma-span|koma-math-run)")[\s>]/

/**
 * `html`, the inline content of one paragraph, with an opening bracket that is its first character
 * and a closing bracket that is its last each put in a marked span (`data-koma-trim`). Where the
 * browser does not trim fullwidth brackets itself, `slide.css` takes the empty half of the glyph
 * off these two (THM-020); a bracket anywhere else is left as it is. Remove once the Chromium Koma
 * draws with supports `text-spacing-trim: trim-both`.
 */
export function markBracketEdges(html: string, edges = { start: true, end: true }): string {
  // Each tag, and for a closing tag the one it closes.
  const starts = new Map<number, { end: number; edge: boolean }>()
  const ends = new Map<number, { start: number; edge: boolean }>()
  const open: { tag: string; edge: boolean }[] = []
  for (const match of html.matchAll(/<(\/?)([a-zA-Z][\w-]*)[^>]*>/g)) {
    const [whole, closing, name] = match
    const at = match.index
    if (closing) {
      const index = open.findLastIndex((tag) => tag.tag === name)
      const opener = open[index]
      if (index >= 0) open.length = index
      ends.set(at + whole.length, { start: at, edge: opener?.edge ?? false })
    } else {
      const edge = EDGE_TAG.test(whole)
      starts.set(at, { end: at + whole.length, edge })
      if (!/^<(?:br|img|input|hr|wbr)\b/.test(whole) && !whole.endsWith('/>'))
        open.push({ tag: name ?? '', edge })
    }
  }
  let first = 0
  for (;;) {
    while (first < html.length && /\s/.test(html[first] ?? '')) first++
    const tag = starts.get(first)
    if (!tag?.edge) break
    first = tag.end
  }
  let last = html.length
  for (;;) {
    while (last > 0 && /\s/.test(html[last - 1] ?? '')) last--
    const tag = ends.get(last)
    if (!tag?.edge) break
    last = tag.start
  }
  const opening = html[first] ?? ''
  const closing = html[last - 1] ?? ''
  const start = edges.start && opening !== '' && TRIMMED_OPENING.includes(opening)
  const end = edges.end && closing !== '' && TRIMMED_CLOSING.includes(closing)
  if (!start && !end) return html
  const middle = html.slice(start ? first + 1 : first, end ? last - 1 : last)
  return (
    html.slice(0, first) +
    (start ? `<span data-koma-trim="start">${opening}</span>` : '') +
    middle +
    (end ? `<span data-koma-trim="end">${closing}</span>` : '') +
    html.slice(last)
  )
}
