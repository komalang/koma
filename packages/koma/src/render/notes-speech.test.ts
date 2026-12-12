import { expect, it } from 'vitest'
import { buildDeck } from '../core/model/deck'
import { renderNotes } from './notes'

const page = (notes: string) => {
  const slide = buildDeck(`[title: Notes]\n\n"""\n${notes}\n"""`).slides[0]
  if (!slide) throw Error('missing page')
  return slide
}

it('LANG-004, PRS-002: stage directions render quietly in single brackets, seconds and all', () => {
  const drawn = renderNotes(page('Say **hello** [[point at the figure]]. [[look here about 10s]]'))
  expect(drawn).toContain('<span class="koma-note-direction">[point at the figure]</span>')
  expect(drawn).toContain('<span class="koma-note-direction">[look here about 10s]</span>')
  expect(drawn).not.toMatch(/\[\[|\]\]/)
})

it.each(['', ' '])(
  'LANG-004 PRS-002: the presenter keeps the written separation around a direction (%j)',
  (gap) => {
    const before = '合図します。'
    const after = '次に進みます。'
    expect(renderNotes(page(`${before}${gap}[[図を指す]]${gap}${after}`))).toBe(
      `<p>${before}${gap}<span class="koma-note-direction">[図を指す]</span>${gap}${after}</p>`,
    )
  },
)

it('LANG-004, PRS-002: unspoken blocks render as quiet Markdown blocks, indented or not', () => {
  const drawn = renderNotes(
    page(
      [
        'Open with the map.',
        '[[',
        '  Questions:',
        '',
        '  - Why *three* lanterns?',
        '  - $x^2$ grows.',
        ']]',
        'Then the harbour.',
        '[[',
        'Hand-written **memo**.',
        ']]',
        '```',
        '[[',
        'kept in code',
        ']]',
        '```',
      ].join('\n'),
    ),
  )
  const blocks = drawn.match(/<div class="koma-note-silent">/g)
  expect(blocks).toHaveLength(2)
  expect(drawn).toMatch(
    /<p>Open with the map\.<\/p><div class="koma-note-silent"><p>Questions:<\/p><ul><li>(?:<p>)?Why <em>three<\/em> lanterns\?/,
  )
  expect(drawn).toContain('data-math-tex="&quot;x^2&quot;"')
  expect(drawn).toMatch(/<\/ul><\/div><p>Then the harbour\.<\/p>/)
  expect(drawn).toContain(
    '<div class="koma-note-silent"><p>Hand-written <strong>memo</strong>.</p></div>',
  )
  expect(drawn).toMatch(/<code>\[\[\nkept in code\n\]\]/)
  expect(drawn).not.toContain('koma-note-silent-label')
})

it('LANG-004, PRS-011: step-advance cues render as unified [▸] chips while non-cue > stays plain', () => {
  const drawn = renderNotes(
    page('Intro [[>]] next [[> **重要**な図を出す]] check [[>0.99 の領域を指す]]'),
  )
  expect(drawn).toContain(
    '<span class="koma-note-direction koma-note-step-cue" data-step-cue=""><span class="koma-note-step-mark">[▸]</span></span>',
  )
  expect(drawn).toContain(
    '<span class="koma-note-direction koma-note-step-cue" data-step-cue=""><span class="koma-note-step-mark">[▸\u00a0</span><strong>重要</strong>な図を出す<span class="koma-note-step-mark">]</span></span>',
  )
  expect(drawn).toContain('<span class="koma-note-direction">[&gt;0.99 の領域を指す]</span>')
})
