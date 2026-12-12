import { describe, expect, it } from 'vitest'
import { buildDeck } from '../model/deck'
import { pageSpeech } from '../model/speaker/page-speech'
import {
  planSpeech,
  planSpeechSteps,
  SPEECH_SPEEDS,
  speechSeconds,
  talkSeconds,
} from './speech-plan'
import { parseStepCue } from './step-cue'

describe('LANG-004, PRS-011: spoken presenter notes', () => {
  it('removes comments, Markdown decoration and directions', () => {
    expect(
      planSpeech([
        {
          body: '# Welcome\n; Skip this line\n**Talk** about [the figure](https://example.test).\n\nNext [[Point]], please. おはよう[[会釈]]ございます。 Done.',
        },
      ]),
    ).toEqual([
      { text: 'Welcome', pause: 0.3 },
      { text: 'Talk about the figure.', pause: 0.7 },
      { text: 'Next, please. おはようございます。 Done.' },
    ])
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
    expect(planSpeech([{ body }])).toEqual([
      { text: 'Open with the map.', pause: 0.3 },
      { text: 'Then the harbour.' },
    ])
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
    expect(pageSpeech(page)).toEqual([
      { text: 'Read this.', pause: 0.7 },
      { text: 'And this, now spoken.' },
    ])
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

  it('LANG-004, PRS-011: parses [[>]] and [[> memo]] as step cues while ignoring [[>0.99]] and plain directions', () => {
    expect(parseStepCue('>')).toEqual({ isCue: true, memo: '' })
    expect(parseStepCue(' > ')).toEqual({ isCue: true, memo: '' })
    expect(parseStepCue('> グラフを表示')).toEqual({ isCue: true, memo: 'グラフを表示' })
    expect(parseStepCue('>\tReveal chart')).toEqual({ isCue: true, memo: 'Reveal chart' })
    expect(parseStepCue('>0.99 の領域を指す')).toEqual({
      isCue: false,
      memo: '>0.99 の領域を指す',
    })
    expect(parseStepCue('Point to the figure')).toEqual({
      isCue: false,
      memo: 'Point to the figure',
    })
    expect(
      planSpeechSteps([
        {
          body: 'まず構成です。[[> グラフ表示]] [[図を指す]] こちらが結果です。[[>]] 精度は[[>0.99]]以上です。[[>]]',
        },
      ]),
    ).toEqual([
      { kind: 'speak', parts: [{ text: 'まず構成です。' }] },
      { kind: 'step' },
      { kind: 'speak', parts: [{ text: 'こちらが結果です。' }] },
      { kind: 'step' },
      { kind: 'speak', parts: [{ text: '精度は以上です。' }] },
      { kind: 'step' },
    ])
    expect(
      planSpeech([{ body: 'まず構成です。[[> グラフ表示]] こちらが結果です。[[>]]' }]),
    ).toEqual([{ text: 'まず構成です。 こちらが結果です。' }])
  })

  const pauses = (body: string) => planSpeech([{ body }]).map(({ text, pause }) => [text, pause])

  it.each([
    [
      '一。二。\n三。\n\n四。',
      [
        ['一。二。', 0.3],
        ['三。', 0.7],
        ['四。', undefined],
      ],
    ],
    // A line broken inside a sentence is only the writer's column.
    ['長い文を\n折り返す。', [['長い文を 折り返す。', undefined]]],
    [
      '「はい。」\n**次。**\nHe said (yes!)\nso.',
      [
        ['「はい。」', 0.3],
        ['次。', 0.3],
        ['He said (yes!)', 0.3],
        ['so.', undefined],
      ],
    ],
    // However many lines are blank, it is one pause.
    [
      '一。\n\n\n\n二。\r\n\r\n三。',
      [
        ['一。', 0.7],
        ['二。', 0.7],
        ['三。', undefined],
      ],
    ],
    [
      '項目:\n- 甲\n- 乙\n  - 丙\n\n# 見出し\n本文',
      [
        ['項目:', 0.3],
        ['甲', 0.3],
        ['乙', 0.3],
        ['丙', 0.7],
        ['見出し', 0.3],
        ['本文', undefined],
      ],
    ],
    [
      '- 甲\n\n- 乙',
      [
        ['甲', 0.7],
        ['乙', undefined],
      ],
    ],
    // A comment, a direction and an unspoken block add no break of their own lines.
    [
      '一。\n; memo\n二。\n[[指す]]\n三。\n[[\nquiet\n]]\n四。',
      [
        ['一。', 0.3],
        ['二。', 0.3],
        ['三。', 0.3],
        ['四。', undefined],
      ],
    ],
    [
      '一。\n\n[[\nquiet\n]]\n二。',
      [
        ['一。', 0.7],
        ['二。', undefined],
      ],
    ],
    // Marks alone are no speech of their own, and nothing pauses before the first words.
    [
      '\n\n一。\n\n…\n\n二。\n\n。',
      [
        ['一。 …', 0.7],
        ['二。 。', undefined],
      ],
    ],
    ['一\f二\v三&#12;四', [['一 二 三 四', undefined]]],
  ])('PRS-011: the lines of notes set the pauses (%j)', (body, said) => {
    expect(pauses(body)).toEqual(said)
  })

  it('PRS-011 LANG-004: a cue adds no pause, and the break beside it falls on its side, once', () => {
    expect(planSpeechSteps([{ body: '一。\n二。\n\n[[>]]\n\n三。[[>]]\n四。\n[[>]]' }])).toEqual([
      { kind: 'speak', parts: [{ text: '一。', pause: 0.3 }, { text: '二。' }] },
      { kind: 'step', before: 0.7 },
      { kind: 'speak', parts: [{ text: '三。' }] },
      { kind: 'step', after: 0.3 },
      { kind: 'speak', parts: [{ text: '四。' }] },
      { kind: 'step' },
    ])
    expect(pauses('一。\n\n[[>]] 二。[[>]] 三。')).toEqual([
      ['一。', 0.7],
      ['二。 三。', undefined],
    ])
  })

  it('PRS-011: a talk lasts its pages, the pauses between them and its silent pages', () => {
    expect(talkSeconds([])).toBe(0)
    expect(talkSeconds([10])).toBe(10)
    // The page with nothing to say is shown for two seconds.
    expect(talkSeconds([10, 0, 5])).toBeCloseTo(18.5)
  })
})
