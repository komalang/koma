import { describe, expect, it } from 'vitest'
import { tokenize } from '../lang/tokens'
import { highlightNotes } from './note-highlight'

/** Each coloured piece as its text and tag, in order. */
const pieces = (text: string) =>
  highlightNotes(text).tokens.map((token) => [text.slice(token.from, token.to), token.tag])
const directions = (text: string) =>
  highlightNotes(text).directions.map((range) => text.slice(range.from, range.to))
const asides = (text: string) =>
  highlightNotes(text).asides.map((range) => text.slice(range.from, range.to))

describe('FP-008, LANG-018: the notes field colours notes as they are read', () => {
  it('LANG-004: a stage direction is one range, its brackets receding as marks', () => {
    const text = 'Pop the balloon. [[point at the figure]] Then wait.'
    expect(directions(text)).toEqual(['[[point at the figure]]'])
    expect(pieces(text)).toEqual([
      ['[[', 'mark'],
      [']]', 'mark'],
    ])
  })

  it('LANG-004: Markdown inside a direction keeps its colours', () => {
    const text = '[[look at *this*]]'
    expect(directions(text)).toEqual([text])
    expect(pieces(text)).toEqual([
      ['[[', 'mark'],
      ['*', 'mark'],
      ['this', 'em'],
      // Marks side by side are one piece.
      ['*]]', 'mark'],
    ])
  })

  it('LANG-004: empty brackets, an escaped bracket and code are not directions', () => {
    for (const text of [
      '[[]] and [[  ]]',
      '\\[[not a direction]]',
      '`[[in code]]`',
      '```\n[[in a fence]]\n```',
    ])
      expect(directions(text)).toEqual([])
    // Brackets with no address are words, not a link.
    expect(pieces('\\[[kept]]')).toEqual([['\\', 'mark']])
    expect(pieces('[like this](https://example.com)').map(([, tag]) => tag)).toEqual([
      'mark',
      'link',
      'mark',
      'url',
      'mark',
    ])
    expect(pieces('`[[in code]]`')).toEqual([
      ['`', 'mark'],
      ['[[in code]]', 'code'],
      ['`', 'mark'],
    ])
  })

  it('LANG-004: an unspoken block spans its [[ and ]] lines, the delimiters receding', () => {
    const text = 'Say hello.\n[[\n  Questions:\n  - *Why* the lamp?\n]]\nGo on.'
    expect(asides(text)).toEqual(['[[\n  Questions:\n  - *Why* the lamp?\n]]'])
    expect(pieces(text)).toEqual([
      ['[[', 'mark'],
      ['-', 'mark'],
      ['*', 'mark'],
      ['Why', 'em'],
      ['*', 'mark'],
      [']]', 'mark'],
    ])
  })

  it('LANG-004: an unclosed block runs to the end; [[ inside a fence or indented opens none', () => {
    expect(asides('Read.\n[[\n  First.\n')).toEqual(['[[\n  First.\n'])
    expect(asides('```\n[[\nnot a block\n]]\n```')).toEqual([])
    expect(asides(' [[\nx\n]]')).toEqual([])
  })

  it('LANG-003: a ; line is a comment, past a block’s indent too, but not inside a fence', () => {
    expect(pieces('; check the timing\nSay it.')).toEqual([['; check the timing', 'comment']])
    expect(pieces('[[\n  ; a quiet memo\n]]')).toEqual([
      ['[[', 'mark'],
      ['; a quiet memo', 'comment'],
      [']]', 'mark'],
    ])
    expect(pieces('```\n; kept\n```').map(([, tag]) => tag)).not.toContain('comment')
    expect(directions('; [[not read]]')).toEqual([])
  })

  it('FMT-011: math keeps its dollars apart from the formula', () => {
    expect(pieces('Energy $x^2$ grows.')).toEqual([
      ['$', 'mark'],
      ['x^2', 'math'],
      ['$', 'mark'],
    ])
  })

  it('Markdown headings, emphasis, list markers and code recede their marks', () => {
    expect(pieces('# Opening\n- **Bold** and `code`')).toEqual([
      ['#', 'mark'],
      [' Opening', 'heading'],
      ['-', 'mark'],
      ['**', 'mark'],
      ['Bold', 'strong'],
      ['**', 'mark'],
      ['`', 'mark'],
      ['code', 'code'],
      ['`', 'mark'],
    ])
  })
})

it('LANG-004 LANG-018: the notes field and source agree on quiet ranges', () => {
  const body = [
    'Lead [[Point to the figure]] after.',
    '`[[literal]]`',
    '; [[comment]]',
    '[[',
    '  Keep this private.',
    '  ; private comment',
    ']]',
  ].join('\n')
  const source = `"""\n${body}\n"""`
  const text = (tag: string) =>
    tokenize(source)
      .filter((token) => token.tag === tag)
      .map((token) => source.slice(token.from, token.to))
  expect(directions(body)).toEqual(text('notes-direction').map((words) => `[[${words}]]`))
  expect(asides(body)[0]).toContain(text('notes-aside')[0])
  expect(text('comment')).toEqual(
    pieces(body)
      .filter(([, tag]) => tag === 'comment')
      .map(([value]) => value),
  )
})
