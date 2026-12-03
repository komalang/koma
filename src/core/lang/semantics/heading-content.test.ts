import { describe, expect, it } from 'vitest'
import { readText, resolve } from '../text'

const warning = (source: string) =>
  readText(source).findings.filter((f) => f.code === 'complex-title-content')
describe('LANG-017: a page heading is one phrasing body', () => {
  it.each([
    'A **strong** [link](https://example.com) with `code` and $x^2$',
    '日本語  \n次の行',
    '',
  ])('accepts phrasing and empty titles without rewriting: %s', (title) => {
    expect(warning(`[title:\n${title}\n]\n`)).toEqual([])
  })
  it.each([
    'First\n\nSecond',
    'First\n\n- one\n- two',
    '| A | B |\n| --- | --- |\n| 1 | 2 |',
    '[box: Child]',
  ])('warns without rejecting or losing complex content: %s', (title) => {
    const source = `[title:\n${title}\n]\n[main: Unchanged]\n`
    const read = readText(source)
    expect(warning(source)).toHaveLength(1)
    const finding = warning(source)[0]
    expect(finding?.level).toBe('warning')
    expect(source.slice(finding?.range?.from, finding?.range?.to)).toContain(title)
    resolve(read)
    expect(read.findings.filter((f) => f.code === 'complex-title-content')).toHaveLength(1)
  })
  it('does not infer page headings from local nested komas', () => {
    expect(warning('[main:\n[box:\nFirst\n\nSecond\n]\n]\n')).toEqual([])
  })
})
