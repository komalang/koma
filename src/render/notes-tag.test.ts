// @vitest-environment jsdom
/**
 * `notes` is no built-in tag: `[notes …]` reads as any other name no theme defines (LANG-004,
 * LANG-006), but what it holds is drawn on no page. Presenter notes are written between `"""`
 * marks only.
 */
import { describe, expect, it } from 'vitest'
import type { Finding } from '../core/lang/core'
import { formatKoma } from '../core/lang/format'
import { readText } from '../core/lang/text'
import { buildDeck } from '../core/model/deck'
import { renderSlide } from './slide'

const ENDS = { LF: '\n', CRLF: '\r\n', CR: '\r' } as const
const short = (findings: readonly Finding[]) =>
  findings.map((f) => ({ code: f.code, level: f.level, line: f.line }))
const said = (source: string) => short(readText(source).findings)
const held = (source: string) => short(formatKoma(source).skipped)
const drawn = (source: string) => {
  const slide = buildDeck(source).slides[0]
  return { notes: slide?.content.notes, html: slide ? renderSlide(slide) : '' }
}
/** The same text with another name no theme defines. */
const other = (source: string) => source.replaceAll('[notes', '[lab-theorem')

describe.each(Object.entries(ENDS))('LANG-004, LANG-006: [notes …] with %s', (_, nl) => {
  const page = (...rows: string[]) => `${['[title: Public]', ...rows].join(nl)}${nl}`
  const forms = {
    one: page('[notes: PRIVATE_MARKER]'),
    block: page('[notes:', '  PRIVATE_MARKER', ']'),
    alone: page('[notes]'),
    word: page('[notes PRIVATE_MARKER]'),
  }

  it('reads and formats each form as it does any other unknown name', () => {
    const unknown = (f: { code: string }) => f.code === 'unknown-tag'
    for (const source of Object.values(forms)) {
      expect(said(source).filter(unknown), source).toEqual(said(other(source)).filter(unknown))
      expect(held(source), source).toEqual(held(other(source)))
      expect(drawn(source).notes, source).toEqual([])
    }
  })

  it('[notes: …] on one line or over several is an unknown element: an error, and unlike other unknown names not drawn', () => {
    for (const source of [forms.one, forms.block]) {
      expect(said(source)).toEqual([{ code: 'unknown-tag', level: 'error', line: 2 }])
      const { html } = drawn(source)
      expect(html).toContain('Public')
      expect(html).not.toContain('PRIVATE_MARKER')
      expect(drawn(other(source)).html).toContain('PRIVATE_MARKER')
    }
  })

  it('LANG-006: [notes] alone is a name written as text, shown and not said', () => {
    expect(said(forms.alone).map((f) => f.code)).not.toContain('name-without-colon')
    expect(drawn(forms.alone).html).toContain('[notes]')
  })

  it('[notes word] is text, as with any name no theme defines', () => {
    expect(said(forms.word).map((f) => f.code)).not.toContain('unknown-tag')
    expect(drawn(forms.word).html).toContain('[notes PRIVATE_MARKER]')
  })
})
