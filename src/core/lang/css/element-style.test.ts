import { describe, expect, it } from 'vitest'
import { formatKoma } from '../format'
import { readText } from '../text'
import { elementStyleValue, readElementStyle, writtenPaddingSides } from './element-style'

it('retains supported declarations and variable references in the source order', () => {
  const result = readElementStyle('color: red; background-color: var(--surface); border-width: 2px')
  expect(result.problems).toEqual([])
  expect(result.css).toContain('color:red')
  expect(result.css).toContain('background-color:var(--surface)')
  expect(result.css).toContain('border-width:2px')
})

it('reads a bullet written in single or double quotes as the same marker (THM-008)', () => {
  const double = readElementStyle('list-style-type: "✔ "')
  const single = readElementStyle("list-style-type: '✔ '")
  expect(double.problems).toEqual([])
  expect(single.problems).toEqual([])
  expect(single.css).toBe(double.css)
  expect(readElementStyle('list-style-type: decimal').problems).toEqual([])
  expect(readElementStyle('list-style-type: none').problems).toEqual([])
})

it('reports a bullet it cannot draw: an unquoted symbol or word, a number or a length', () => {
  for (const value of ['✔', 'check', '3', '12px', '"✔" "★"'])
    expect(readElementStyle(`list-style-type: ${value}`).problems).toEqual([
      'Invalid element style value: list-style-type',
    ])
})

it('identifies the explicitly winning value while leaving theme defaults unset', () => {
  expect(elementStyleValue('color:red !important;color:blue', 'color')).toBe('red')
  expect(elementStyleValue('color:red;color:blue', 'color')).toBe('blue')
  expect(elementStyleValue('color:red', 'background-color')).toBeUndefined()
})

it('drops unsupported and resource-loading declarations while reporting them', () => {
  const result = readElementStyle(
    'color: blue; position: fixed; background-color: url(https://example.invalid/x); mystery: 3',
  )
  expect(result.css).toBe('color:blue')
  expect(result.problems).toHaveLength(3)
  expect(result.problems.join(' ')).toContain('position')
  expect(result.problems.join(' ')).toContain('background-color')
  expect(result.problems.join(' ')).toContain('mystery')
})

it('does not allow a resource URL hidden in a CSS variable fallback', () => {
  const result = readElementStyle(
    'color: var(--custom, url(https://example.invalid/private)); color: red',
  )
  expect(result.css).toBe('color:red')
  expect(result.problems).toHaveLength(1)
})

it('accepts a solid background color but rejects gradients as an element fill', () => {
  expect(readElementStyle('background-color: #123456').css).toBe('background-color:#123456')
  const gradient = readElementStyle('background-color: linear-gradient(red, blue)')
  expect(gradient.css).toBe('')
  expect(gradient.problems).toHaveLength(1)
  const image = readElementStyle('background-image: linear-gradient(red, blue)')
  expect(image.css).toBe('')
  expect(image.problems).toHaveLength(1)
})

it('accepts safe vertical alignment without accepting resource values', () => {
  expect(readElementStyle('align-content: safe center').css).toBe('align-content:safe center')
  expect(readElementStyle('align-content: url(https://example.invalid/x)').problems).toHaveLength(1)
})

describe('LANG-004: a line on one side of the frame, as CSS names it', () => {
  const SIDES = ['top', 'right', 'bottom', 'left']
  it('takes each side as its shorthand and as its width, colour and style', () => {
    for (const side of SIDES) {
      const written = `border-${side}: 2px solid #2d287f; border-${side}-width: 3px; border-${side}-color: red; border-${side}-style: dashed`
      const result = readElementStyle(written)
      expect(result.problems, side).toEqual([])
      for (const part of ['', '-width', '-color', '-style'])
        expect(result.css, `${side}${part}`).toContain(`border-${side}${part}:`)
    }
  })

  it('says a side value no line takes, and still not the border shorthand', () => {
    expect(readElementStyle('border-bottom: 2px wavy red').problems).toEqual([
      'Invalid element style value: border-bottom',
    ])
    expect(readElementStyle('border-top-width: red').problems).toEqual([
      'Invalid element style value: border-top-width',
    ])
    expect(readElementStyle('border: 1px solid red').problems).toEqual([
      'Unsupported element style: border',
    ])
  })

  it('reads a side as written, and lints and formats it without a finding', () => {
    const source =
      '+++\n\n[title style="border-bottom: 2px solid #2d287f":\n  A title\n]\n[box x=10% y=40% w=40% h=20% style="border-left-width: 4px; border-left-style: solid":\n  A\n]\n'
    expect(readText(source).findings).toEqual([])
    expect(formatKoma(source).changes).toEqual([])
  })
})

describe('LANG-004, FP-017: padding on one side, as CSS names it', () => {
  it('takes each side with the values padding takes, and says any other as bad', () => {
    for (const side of ['top', 'right', 'bottom', 'left']) {
      const result = readElementStyle(`padding-${side}: 12px; padding-${side}: 1.5em`)
      expect(result.problems, side).toEqual([])
      expect(result.css).toBe(`padding-${side}:12px;padding-${side}:1.5em`)
      expect(readElementStyle(`padding-${side}: 5%`).problems).toEqual([])
      expect(readElementStyle(`padding-${side}: red`).problems).toEqual([
        `Invalid element style value: padding-${side}`,
      ])
      expect(readElementStyle(`padding-${side}: 1px 2px`).problems).toEqual([
        `Invalid element style value: padding-${side}`,
      ])
    }
    expect(readElementStyle('padding-top: -4px').problems).toEqual(
      readElementStyle('padding: -4px').problems.map((problem) =>
        problem.replace('padding', 'padding-top'),
      ),
    )
  })

  it('reads each side as CSS does: the later wins, and !important over the rest', () => {
    expect(writtenPaddingSides('')).toBeUndefined()
    expect(writtenPaddingSides('color: red')).toBeUndefined()
    expect(writtenPaddingSides('padding-left: 4px')).toEqual([
      undefined,
      undefined,
      undefined,
      '4px',
    ])
    expect(writtenPaddingSides('padding: 8px 16px; padding-left: 4px')).toEqual([
      '8px',
      '16px',
      '8px',
      '4px',
    ])
    expect(writtenPaddingSides('padding-left: 4px; padding: 8px 16px')).toEqual([
      '8px',
      '16px',
      '8px',
      '16px',
    ])
    expect(writtenPaddingSides('padding-top: 2px !important; padding: 1px 2px 3px')).toEqual([
      '2px',
      '2px',
      '3px',
      '2px',
    ])
    expect(writtenPaddingSides('padding: calc(1em + 2px) 8px')).toEqual([
      'calc(1em + 2px)',
      '8px',
      'calc(1em + 2px)',
      '8px',
    ])
  })

  it('reads a side as written, and lints and formats it without a finding', () => {
    const source =
      '+++\n\n[box x=10% y=40% w=40% h=20% style="padding: 8px; padding-left: 32px":\n  A\n]\n'
    expect(readText(source).findings).toEqual([])
    expect(formatKoma(source).changes).toEqual([])
    const bad = '+++\n\n[box x=10% y=40% w=40% h=20% style="padding-top: red":\n  A\n]\n'
    expect(readText(bad).findings.map((finding) => finding.code)).toEqual(['bad-value'])
  })

  it('moves a padding side written as an attribute into style', () => {
    const source = '+++\n\n[box x=10% y=40% w=40% h=20% padding-top=8px:\n  A\n]\n'
    expect(readText(source).findings.map((finding) => finding.code)).toEqual([
      'presentation-attribute',
    ])
  })
})

it('LANG-004: a style read again gives the same reading, which its reader may change', () => {
  const first = readElementStyle('color: red; margin: 1px')
  first.problems.push('changed by its reader')
  const again = readElementStyle('color: red; margin: 1px')
  expect(again).toEqual({ css: 'color:red', problems: ['Unsupported element style: margin'] })
  // What is left out depends on what is drawn elsewhere, and what is said on what it is for.
  expect(readElementStyle('color: red', new Set(['color'])).css).toBe('')
  expect(readElementStyle('margin: 1px', undefined, undefined, 'page').problems).toEqual([
    'Unsupported page style: margin',
  ])
})
