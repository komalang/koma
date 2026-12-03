import { describe, expect, it } from 'vitest'
import { applyChanges, formatKoma } from '../format'
import { meaning } from './meaning'

const format = (source: string) => applyChanges(source, formatKoma(source).changes)

describe('one empty line around every page break (LANG-019)', () => {
  for (const eol of ['\n', '\r\n']) {
    const lines = (...text: string[]) => text.join(eol)
    const crlf = eol === '\r\n' ? ' (CRLF)' : ''

    it(`LANG-019: an empty line goes after +++ before its page settings${crlf}`, () => {
      const source = lines(
        '[title: A]',
        '',
        '+++',
        '---',
        'layout: cover',
        '---',
        '',
        '[title: B]',
        '',
      )
      expect(format(source)).toBe(
        lines('[title: A]', '', '+++', '', '---', 'layout: cover', '---', '', '[title: B]', ''),
      )
    })

    it(`LANG-019: an empty line goes before +++${crlf}`, () => {
      const source = lines('[title: A]', '+++', '', '[title: B]', '')
      expect(format(source)).toBe(lines('[title: A]', '', '+++', '', '[title: B]', ''))
    })

    it(`LANG-019: formatting around page breaks keeps meaning and is idempotent${crlf}`, () => {
      const source = lines(
        '===',
        'title: Deck',
        '===',
        '[title: A]',
        '+++',
        '---',
        'layout: section',
        '---',
        '[title: B]',
        '+++',
        '[title: C]',
        '',
      )
      const once = format(source)
      expect(once).toBe(
        lines(
          '===',
          'title: Deck',
          '===',
          '',
          '[title: A]',
          '',
          '+++',
          '',
          '---',
          'layout: section',
          '---',
          '',
          '[title: B]',
          '',
          '+++',
          '',
          '[title: C]',
          '',
        ),
      )
      expect(meaning(once)).toBe(meaning(source))
      expect(format(once)).toBe(once)
    })

    it(`LANG-019: extra empty lines an author wrote around +++ are kept${crlf}`, () => {
      const source = lines(
        '[title: A]',
        '',
        '',
        '+++',
        '',
        '',
        '---',
        'skip: true',
        '---',
        '',
        '[title: B]',
        '',
      )
      expect(format(source)).toBe(source)
    })
  }
})
