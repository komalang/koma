import { expect, it } from 'vitest'
import { node, str } from '../../tree'
import { parseInline } from './markdown'

it('LANG-011: combined emphasis can contain complete inline math, code and a link', () => {
  expect(parseInline('***A $x+1$ `c` [site](https://example.invalid) B***')).toEqual([
    node(
      'strong',
      [],
      [
        node(
          'em',
          [],
          [
            'A ',
            node('math', [], ['x+1']),
            ' ',
            node('code', [], ['c']),
            ' ',
            node('link', [['href', str('https://example.invalid')]], ['site']),
            ' B',
          ],
        ),
      ],
    ),
  ])
})

it('LANG-011: an incomplete atom cannot swallow or truncate the remaining text', () => {
  const before = parseInline('***A $x***y$ B***')
  expect(JSON.stringify(before)).toContain('x***y')
  expect(before.some((value) => typeof value === 'string' && value.includes('***'))).toBe(true)
})
