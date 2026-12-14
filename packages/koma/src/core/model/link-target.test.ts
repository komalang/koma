import { describe, expect, it } from 'vitest'
import { buildDeck } from './deck'
import { linkTarget } from './link-target'

const deck = buildDeck(
  '[title: One]\n\n+++\n---\nid: results\n---\n\n[title: Two]\n\n+++\n\n[box #chart x=10% y=10% w=30%: Three]\n',
  undefined,
)

describe('LANG-024: where a footnote link leads', () => {
  it('leaves the deck only for http, https and mailto', () => {
    expect(linkTarget('https://example.com/a b')).toEqual({
      kind: 'web',
      url: 'https://example.com/a%20b',
    })
    expect(linkTarget(' HTTP://example.com/ ')).toEqual({ kind: 'web', url: 'http://example.com/' })
    expect(linkTarget('mailto:someone@example.com')).toEqual({
      kind: 'web',
      url: 'mailto:someone@example.com',
    })
    for (const href of [
      'javascript:alert(1)',
      'JavaScript:alert(1)',
      'data:text/html,hi',
      'file:///etc/hosts',
      'ftp://example.com/',
      'vbscript:x',
      'notes.pdf',
      '//example.com/',
      '',
    ])
      expect(linkTarget(href), href).toEqual({ kind: 'refused', href })
  })

  it('finds a page of the deck by its number or by an id it has or holds', () => {
    expect(linkTarget('#2', deck.slides)).toEqual({ kind: 'page', index: 1 })
    expect(linkTarget('#results', deck.slides)).toEqual({ kind: 'page', index: 1 })
    expect(linkTarget('#chart', deck.slides)).toEqual({ kind: 'page', index: 2 })
    for (const href of ['#0', '#4', '#missing', '#', '#%E0%A4%A'])
      expect(linkTarget(href, deck.slides), href).toEqual({ kind: 'refused', href })
  })
})
