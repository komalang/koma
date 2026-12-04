import { describe, expect, it } from 'vitest'
import { buildDeck } from '../model/deck'
import { pageSpeech } from '../model/speaker/page-speech'
import { planSpeech, SPEECH_SPEEDS, speechSeconds } from './speech-plan'

describe('LANG-004, PRS-011: spoken presenter notes', () => {
  it('removes comments, Markdown decoration and directions', () => {
    expect(
      planSpeech([
        {
          body: '# Welcome\n; Skip this line\n**Talk** about [the figure](https://example.test).\n\nNext [[Point]], please. おはよう[[会釈]]ございます。 Done.',
        },
      ]),
    ).toEqual([{ text: 'Welcome Talk about the figure. Next, please. おはようございます。 Done.' }])
  })

  it.each([
    ['合図します。 [[図を指す]] 次に進みます。', '合図します。 次に進みます。'],
    ['合図します。[[図を指す]]次に進みます。', '合図します。次に進みます。'],
    ['[[Point]] Say this. [[Pause]] Continue. [[Close]]', 'Say this. Continue.'],
  ])('LANG-004: skipping a direction keeps the surrounding speech in order (%s)', (body, said) => {
    expect(planSpeech([{ body }])).toEqual([{ text: said }])
  })

  it('reads no pause from a direction: seconds are plain words in it', () => {
    expect(
      planSpeech([{ body: 'A [[point at the figure]] B [[look here about 10s]] C [[0.8s]] D' }]),
    ).toEqual([{ text: 'A B C D' }])
  })

  it('reads the former inline attributes as plain text', () => {
    expect(planSpeech([{ body: 'Next [Point]{speak=false}.' }])).toEqual([
      { text: 'Next [Point]{speak=false}.' },
    ])
  })

  it('leaves out unspoken blocks, indented or not, with their lists, math and directions', () => {
    const body = [
      'Open with the map.',
      '[[',
      '  Likely questions:',
      '',
      '  - Why *three* lanterns?',
      '  - $x^2$ comes from [[the old ledger]].',
      ']]',
      'Then the harbour.',
      '[[',
      'Hand-written, not indented.',
      ']]',
    ].join('\n')
    expect(planSpeech([{ body }])).toEqual([{ text: 'Open with the map. Then the harbour.' }])
    expect(planSpeech([{ body: '[[\n  Only a memo.\n]]' }])).toEqual([])
    expect(planSpeech([{ body: 'Said.\n[[\n  Unclosed memo.' }])).toEqual([{ text: 'Said.' }])
  })

  it('reads [[ and ]] in a fence as the fence text', () => {
    expect(planSpeech([{ body: '```\n[[\nin code\n]]\n```' }])).toEqual([{ text: '[[ in code ]]' }])
  })

  it('joins several blocks in order and reports a retired speak attribute', () => {
    const source = [
      '[title: A fictional page]',
      '"""\nRead this.\n"""',
      '""" speak=false\nAnd this, now spoken.\n"""',
    ].join('\n\n')
    const deck = buildDeck(source)
    expect(deck.findings.map((finding) => finding.code)).toEqual(['unknown-note-attribute'])
    const page = deck.slides[0]
    if (!page) throw Error('missing page')
    expect(pageSpeech(page)).toEqual([{ text: 'Read this. And this, now spoken.' }])
  })

  it('recognizes directives only in notes Markdown outside literals', () => {
    expect(
      planSpeech([{ body: '`[[Literal 10s]]` \\[[Escaped]] [[]] [[ ]] &amp; ready' }]),
    ).toEqual([{ text: '[[Literal 10s]] [[Escaped]] [[]] [[ ]] & ready' }])
    expect(planSpeech([{ body: '; only a comment\n[[direction]]' }])).toEqual([])
    expect(planSpeech([{ body: '```\n[[in code]]\n```' }])).toEqual([{ text: '[[in code]]' }])
  })

  it('computes each rate from the exact same standard audio length', () => {
    expect(SPEECH_SPEEDS.map((rate) => speechSeconds(19.75, rate))).toEqual([
      19.75 / 0.85,
      19.75,
      19.75 / 1.15,
    ])
  })
})
