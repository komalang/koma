import { describe, expect, it } from 'vitest'
import { noteSegments } from './asides'

describe('LANG-004: unspoken [[ … ]] blocks in notes', () => {
  it('reads an indented block without its structural indent', () => {
    expect(
      noteSegments(
        'Say the greeting.\n[[\n  Questions:\n  - *Why* the lamp?\n    - Spare bulbs.\n]]\nGo on.',
      ),
    ).toEqual([
      { text: 'Say the greeting.', aside: false },
      { text: 'Questions:\n- *Why* the lamp?\n  - Spare bulbs.', aside: true },
      { text: 'Go on.', aside: false },
    ])
  })

  it('reads an unindented hand-written block as written', () => {
    expect(noteSegments('[[\nAnswer: the river.\n- one\n  - nested\n]]')).toEqual([
      { text: 'Answer: the river.\n- one\n  - nested', aside: true },
    ])
  })

  it('keeps blank lines, math and an unclosed block to the end', () => {
    expect(noteSegments('Read.\n[[\n  First.\n\n  $$\n  a^2\n  $$\n')).toEqual([
      { text: 'Read.', aside: false },
      { text: 'First.\n\n$$\na^2\n$$\n', aside: true },
    ])
  })

  it('takes [[ and ]] inside fences, indented or followed by text, as text', () => {
    const fenced = '```\n[[\nnot a block\n]]\n```'
    expect(noteSegments(fenced)).toEqual([{ text: fenced, aside: false }])
    expect(noteSegments(' [[\nx\n]]')).toEqual([{ text: ' [[\nx\n]]', aside: false }])
    expect(noteSegments('[[ look ]]\n')).toEqual([{ text: '[[ look ]]\n', aside: false }])
    expect(noteSegments('[[\n  ```\n  ]]\n  ```\n]]')).toEqual([
      { text: '```\n]]\n```', aside: true },
    ])
  })

  it('reads CRLF lines', () => {
    expect(noteSegments('A.\r\n[[\r\n  B.\r\n]]\r\nC.')).toEqual([
      { text: 'A.\r', aside: false },
      { text: 'B.', aside: true },
      { text: 'C.', aside: false },
    ])
  })
})
