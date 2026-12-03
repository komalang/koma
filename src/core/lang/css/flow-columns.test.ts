import { describe, expect, it } from 'vitest'
import { readElementStyle } from './element-style'
import {
  multiColumn,
  pageBreakDeclarations,
  pageBreakProblems,
  pageBreakValue,
} from './flow-columns'

describe('flow columns in CSS (LYT-019, LYT-020, THM-032)', () => {
  it('LYT-019: more than one column, by count or by width, makes a multi-column container', () => {
    expect(multiColumn('2', 'auto')).toBe(true)
    expect(multiColumn('auto', '12em')).toBe(true)
    expect(multiColumn('auto', '180px')).toBe(true)
    expect(multiColumn('1', 'auto')).toBe(false)
    expect(multiColumn('auto', 'auto')).toBe(false)
    expect(multiColumn('', '')).toBe(false)
  })

  it('THM-032: an element style takes the multi-column and fragmentation properties', () => {
    const read = readElementStyle(
      'columns: 2; column-gap: 24px; column-rule: 1px solid #8a929b; column-fill: auto; column-span: all; break-inside: avoid; break-before: column',
    )
    expect(read.problems).toEqual([])
    expect(read.css).toContain('columns:2')
    expect(read.css).toContain('column-rule:1px solid #8a929b')
    expect(read.css).toContain('break-inside:avoid')
  })

  it('LYT-020: a page break is a page value; column and avoid values are kept quietly', () => {
    expect(pageBreakValue('break-before', 'page')).toBe(true)
    expect(pageBreakValue('break-after', 'left')).toBe(true)
    expect(pageBreakValue('break-after', 'recto')).toBe(true)
    expect(pageBreakValue('break-inside', 'avoid-page')).toBe(true)
    expect(pageBreakValue('break-before', 'column')).toBe(false)
    expect(pageBreakValue('break-inside', 'avoid')).toBe(false)
    expect(pageBreakValue('break-after', 'var(--break)')).toBe(false)
    expect(pageBreakValue('break-after', 'inherit')).toBe(false)
    expect(pageBreakValue('column-span', 'page')).toBe(false)
  })

  it('LYT-020: a page break in a style is said as bad-value and kept', () => {
    const read = readElementStyle('break-before: page')
    expect(read.css).toBe('break-before:page')
    expect(read.problems).toEqual([])
    expect(pageBreakProblems('break-before: page; break-inside: avoid')).toEqual([
      'Page break in element style: break-before: page',
    ])
  })

  it('LYT-020: a page break in a style sheet is found at its declaration', () => {
    const sheet = 'box.a { break-inside: avoid; }\nbox.b { break-before: page; }\n'
    expect(pageBreakDeclarations(sheet)).toEqual([
      { property: 'break-before', value: 'page', offset: sheet.indexOf('break-before') },
    ])
  })
})
