import { describe, expect, it } from 'vitest'
import { applyChanges, formatKoma } from '../lang/format'
import { notesTimeLine, readClock, spellClock } from '../lang/semantics/pages/talk-time'
import { applyChange, readText } from '../lang/text'
import { buildDeck } from './deck'

const findings = (src: string, code: string) =>
  readText(src).findings.filter((finding) => finding.code === code)

describe('time settings (LANG-029)', () => {
  it('LANG-029: reads minutes and seconds, and nothing else', () => {
    expect(['1:03', '0:00', '20:00', '120:30', ' 2:05 '].map(readClock)).toEqual([
      63, 0, 1200, 7230, 125,
    ])
    for (const bad of ['2m', '1:3', '1:60', '90', '1:03:00', '', '-1:00', '1234:00'])
      expect(readClock(bad)).toBeUndefined()
    expect([0, 5, 63, 1200, 7230].map(spellClock)).toEqual([
      '0:00',
      '0:05',
      '1:03',
      '20:00',
      '120:30',
    ])
  })

  it('LANG-029: a page’s duration: is its planned time; the deck’s total-duration: the whole', () => {
    const deck = buildDeck(
      '===\ntitle: Talk\ntotal-duration: 20:00\n===\n\n---\nduration: 1:03\n---\n\n[title: A]\n\n+++\n\n[title: B]\n',
    )
    expect(deck.findings).toEqual([])
    expect(deck.timeTotal).toBe(1200)
    expect(deck.slides.map((slide) => slide.time)).toEqual([63, undefined])
  })

  it('LANG-029 LANG-002 PAGE-003: former time-total, name, and kind settings are untreated and left as written', () => {
    const source =
      '\ufeff===\r\nname: Talk\r\n"time-total": 20:00\r\nkind: "document"\r\n===\r\n\r\n[title: A]\r\n'
    expect(buildDeck(source).timeTotal).toBeUndefined()
    expect(buildDeck(source).frontmatter.title).toBeUndefined()
    expect(readText(source).settings.type).toBeUndefined()
    expect(findings(source, 'unknown-setting')).toHaveLength(3)
    expect(applyChanges(source, formatKoma(source).changes)).toBe(source)
  })

  it('LANG-029: a value that is not m:ss is bad-value, plans nothing and stays written', () => {
    for (const [value, detail] of [
      ['2m', 'duration: 2m'],
      ['1:75', 'duration: 1:75'],
      ['90', 'duration'],
    ] as const) {
      const src = `---\nduration: ${value}\n---\n\n[title: A]\n`
      const deck = buildDeck(src)
      expect(deck.slides[0]?.time).toBeUndefined()
      expect(deck.findings.map((f) => [f.code, f.detail])).toEqual([['bad-value', detail]])
    }
    const deck = buildDeck('===\ntotal-duration: soon\n===\n\n[title: A]\n')
    expect(deck.timeTotal).toBeUndefined()
    expect(deck.findings.map((f) => [f.code, f.detail])).toEqual([
      ['bad-value', 'total-duration: soon'],
    ])
    expect(deck.frontmatter.data['total-duration']).toBeUndefined()
  })

  it('LANG-029: duration is a page setting and total-duration a deck setting', () => {
    expect(
      findings('===\nduration: 1:00\n===\n\n[title: A]\n', 'setting-out-of-scope'),
    ).toHaveLength(1)
    expect(
      findings('---\ntotal-duration: 1:00\n---\n\n[title: A]\n', 'setting-out-of-scope'),
    ).toHaveLength(1)
  })
})

describe('a time sum in the notes (LANG-029)', () => {
  it('LANG-029: reads the page time from the line, after = or as the sum', () => {
    expect(notesTimeLine('0:59 + 0:04 = 1:03')).toBe(63)
    expect(notesTimeLine('  0:45+0:15  ')).toBe(60)
    expect(notesTimeLine('1:03')).toBe(63)
    // The value after = wins over a sum that does not add up.
    expect(notesTimeLine('0:30 + 0:30 = 1:10')).toBe(70)
    for (const prose of ['About 1:03', '1:03 here', '0:59 + ', '= 1:03', '1:3'])
      expect(notesTimeLine(prose)).toBeUndefined()
  })

  it('LANG-029: is never read as the page’s time', () => {
    const src = '[title: A]\n\n"""\n0:59 + 0:04 = 1:03\n"""\n'
    expect(buildDeck(src).slides[0]?.time).toBeUndefined()
  })

  it('LANG-029: a first notes line of that form gets a note with one fix into a new block', () => {
    const src = '[title: A]\n\n"""\n0:59 + 0:04 = 1:03\nSay hello.\n"""\n'
    const [said, ...more] = findings(src, 'notes-time')
    expect(more).toEqual([])
    expect(said).toMatchObject({ level: 'note', line: 4, detail: '1:03' })
    expect(src.slice(said?.range?.from, said?.range?.to)).toBe('0:59 + 0:04 = 1:03')
    const fixed = applyChange(src, said?.fix ?? { from: 0, to: 0, insert: '' })
    expect(fixed).toBe('---\nduration: 1:03\n---\n\n[title: A]\n\n"""\nSay hello.\n"""\n')
    expect(buildDeck(fixed).slides[0]?.time).toBe(63)
    expect(readText(fixed).findings).toEqual([])
  })

  it('LANG-029: the fix adds duration: to the page’s own block and keeps everything else', () => {
    const src =
      '===\ntitle: T\n===\n\n[title: A]\n\n+++\n\n---\nlayout: content # mine\n---\n\n[title: B]\n\n"""\n; rehearsal\n0:45 + 0:15\n"""\n\n+++\n\n[title: C]\n'
    const [said] = findings(src, 'notes-time')
    expect(said?.detail).toBe('1:00')
    const fixed = applyChange(src, said?.fix ?? { from: 0, to: 0, insert: '' })
    expect(fixed).toBe(
      '===\ntitle: T\n===\n\n[title: A]\n\n+++\n\n---\nlayout: content # mine\nduration: 1:00\n---\n\n[title: B]\n\n"""\n; rehearsal\n"""\n\n+++\n\n[title: C]\n',
    )
    expect(buildDeck(fixed).slides.map((s) => s.time)).toEqual([undefined, 60, undefined])
  })

  it('LANG-029: notes holding only the line go with it, and CRLF is kept', () => {
    const src = '+++\r\n\r\n[title: A]\r\n\r\n"""\r\n1:30\r\n"""\r\n'
    const [said] = findings(src, 'notes-time')
    const fixed = applyChange(src, said?.fix ?? { from: 0, to: 0, insert: '' })
    expect(fixed).toBe('+++\r\n\r\n---\r\nduration: 1:30\r\n---\r\n\r\n[title: A]\r\n')
  })

  it('LANG-029: says nothing when the page plans a time, or the first line is prose', () => {
    expect(
      findings('---\nduration: 1:00\n---\n\n[title: A]\n\n"""\n1:03\n"""\n', 'notes-time'),
    ).toEqual([])
    expect(
      findings('---\nduration: 2m\n---\n\n[title: A]\n\n"""\n1:03\n"""\n', 'notes-time'),
    ).toEqual([])
    expect(findings('[title: A]\n\n"""\nOpen with 1:03\n1:03\n"""\n', 'notes-time')).toEqual([])
  })

  it('LANG-029: unclosed notes or a block the writer cannot add to get no fix', () => {
    expect(findings('[title: A]\n\n"""\n1:03\n', 'notes-time')).toEqual([])
    const [flow] = findings(
      '---\n{layout: content}\n---\n\n[title: A]\n\n"""\n1:03\n"""\n',
      'notes-time',
    )
    expect(flow?.code).toBe('notes-time')
    expect(flow?.fix).toBeUndefined()
  })
})

describe('a page’s time: is not a setting (LANG-029)', () => {
  // Public release keeps no compatibility for retired forms (2026-11-17): `time:` is unknown.
  it('LANG-029: a page’s time: is an unknown setting, plans nothing and has no fix', () => {
    for (const value of ['1:15', '2m']) {
      const src = `---\nlayout: content\ntime: ${value}\n---\n\n[title: A]\n`
      const deck = buildDeck(src)
      expect(deck.slides[0]?.time).toBeUndefined()
      expect(deck.findings.map((f) => [f.code, f.detail])).toEqual([['unknown-setting', 'time']])
      expect(readText(src).findings.every((f) => f.fix === undefined)).toBe(true)
    }
  })

  it('LANG-029: with duration: on the page, time: is unknown and duration: is the plan', () => {
    const deck = buildDeck('---\nduration: 2:00\ntime: 1:15\n---\n\n[title: A]\n')
    expect(deck.slides[0]?.time).toBe(120)
    expect(deck.findings.map((f) => f.code)).toEqual(['unknown-setting'])
  })

  it('LANG-029: a page with only time: is offered the notes move into duration:', () => {
    const [said] = findings('---\ntime: 1:00\n---\n\n[title: A]\n\n"""\n1:03\n"""\n', 'notes-time')
    expect(said?.fix).toBeDefined()
  })
})
