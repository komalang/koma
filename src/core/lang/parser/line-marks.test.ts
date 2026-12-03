import { describe, expect, it } from 'vitest'
import {
  blockMarkLength,
  closesDirective,
  headingHead,
  isCodeEdge,
  itemHead,
  lineMark,
  listLine,
  slotSeparator,
  startsBlock,
} from './line-marks'

describe('marks at the heads of lines', () => {
  it('reads a list item, its indent and its number', () => {
    expect(itemHead('  - one')).toEqual({ indent: '  ', mark: '-', number: undefined, length: 4 })
    expect(itemHead('3) three')).toEqual({ indent: '', mark: '3)', number: '3', length: 3 })
    expect(itemHead('-one')).toBeNull()
  })

  it('reads a heading only with a space after its marks', () => {
    expect(headingHead('## Two')).toEqual({ level: 2, length: 3 })
    expect(headingHead('##Two')).toBeNull()
    expect(headingHead('####### Seven')).toBeNull()
  })

  it('measures the mark the canvas hides', () => {
    expect(blockMarkLength('# Title')).toBe(2)
    expect(blockMarkLength('    * deep')).toBe(6)
    expect(blockMarkLength('> quoted')).toBe(2)
    expect(blockMarkLength('plain')).toBeUndefined()
  })

  it('reads a line of a list or a quote, with only its mark too', () => {
    expect(listLine('  1. first')).toEqual({
      indent: '  ',
      mark: '1.',
      number: '1',
      delimiter: '.',
      space: ' ',
      words: 'first',
    })
    expect(listLine('>')?.space).toBeUndefined()
    expect(listLine('text')).toBeNull()
  })
})

describe('the marks the format pane reads (FP-004)', () => {
  it("reads a line's type, its indent and its mark with the blanks after it", () => {
    expect(lineMark('  ##  Two')).toEqual({
      indent: '  ',
      mark: '##  ',
      kind: 'heading',
      level: 2,
      length: 6,
    })
    expect(lineMark('-\tone')).toMatchObject({ mark: '-\t', kind: 'bullet', length: 2 })
    expect(lineMark('12) twelve')).toMatchObject({ mark: '12) ', kind: 'number' })
    expect(lineMark('>quote')).toMatchObject({ mark: '>', kind: 'quote', length: 1 })
  })

  it('reads no mark without a blank after it, or with more than six #', () => {
    expect(lineMark('#Title')).toEqual({
      indent: '',
      mark: '',
      kind: undefined,
      level: 0,
      length: 0,
    })
    expect(lineMark('####### Seven')).toMatchObject({ mark: '', kind: undefined })
    expect(lineMark('  words')).toMatchObject({ indent: '  ', mark: '', length: 2 })
  })
})

describe("lines that end a footnote's definition (FMT-020)", () => {
  it('starts a block other than a paragraph', () => {
    for (const line of [
      '# Head',
      '#',
      '- item',
      '1. one',
      '>',
      ':::note',
      '$$',
      '```',
      '~~~',
      '| a |',
    ])
      expect(startsBlock(line), line).toBe(true)
  })

  it('leaves words and marks without their blank', () => {
    for (const line of ['words', '#tag', '-one', '1.5 times', '``inline``', '::'])
      expect(startsBlock(line), line).toBe(false)
  })
})

describe('lines that change the structure', () => {
  it('finds the edges of code and math', () => {
    for (const line of ['```js', '  ~~~', '$$']) expect(isCodeEdge(line)).toBe(true)
    expect(isCodeEdge('`code`')).toBe(false)
  })

  it('names the slot of a separator line', () => {
    expect(slotSeparator('::right::')).toBe('right')
    expect(slotSeparator('::right:: ')).toBe('right')
    expect(slotSeparator('::Right::')).toBeUndefined()
  })

  it('closes a directive with any number of colons', () => {
    expect(closesDirective(':::')).toBe(true)
    expect(closesDirective('::::  ')).toBe(true)
    expect(closesDirective('::')).toBe(false)
  })
})
