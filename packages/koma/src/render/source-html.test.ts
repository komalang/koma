import { describe, expect, it } from 'vitest'
import { tokenize } from '../core/lang/tokens'
import { highlightKoma } from './koma/koma-syntax'
import { komaSourceHtml, outside, sourceHtml, tagStyles } from './source-html'

const classes = (html: string) => [...html.matchAll(/class="([^"]+)"/g)].map((m) => m[1])
/** The colour class each character is shown with; heading roles carry no colour (LANG-018). */
const perCharacter = (html: string) =>
  [...html.matchAll(/<span class="([^"]+)">([^<]*)<\/span>|([^<]+)/g)].flatMap((m) => {
    const name = (m[1] ?? '').replace(/ ?koma-source-\w+/g, '')
    return [...text(m[2] ?? m[3] ?? '')].map(() => name)
  })
const text = (html: string) =>
  html
    .replace(/<[^>]*>/g, '')
    .replaceAll('&lt;', '<')
    .replaceAll('&gt;', '>')
    .replaceAll('&quot;', '"')
    .replaceAll('&amp;', '&')

describe('LANG-018: source shown as text is coloured as the source pane colours it', () => {
  const deck =
    '===\ncss: |\n  page.note { color: red; }\n===\n\n[title: A <b>]\n[col .outline weight=2: x]\n+++\n'

  it('keeps every character of the source, escaped', () => {
    expect(text(komaSourceHtml(deck))).toBe(deck)
    expect(komaSourceHtml('[title: <b>]')).toContain('&lt;b&gt;')
  })

  it('gives Koma text the tagger’s colours, as the static samples do', () => {
    const plain = '[title: A]\n[col .outline weight=2: x]\n+++\n'
    expect(perCharacter(komaSourceHtml(plain))).toEqual(perCharacter(highlightKoma(plain)))
  })

  it('gives a CSS body the CSS parser’s roles and no Koma colour', () => {
    const html = komaSourceHtml(deck)
    expect(html).toContain('<span class="tok-typeName">page</span>')
    const body = deck.indexOf('  page') + 2
    const end = deck.indexOf('\n', body)
    const kept = outside(tagStyles(tokenize(deck)), [{ from: body, to: end }])
    expect(kept.some((s) => s.from < end && s.to > body)).toBe(false)
  })

  it('colours a shell comment as a comment and JSON as settings; other languages stay plain', () => {
    expect(sourceHtml('koma check a.koma  # report', 'sh')).toBe(
      'koma check a.koma  <span class="koma-syntax-comment"># report</span>',
    )
    expect(classes(sourceHtml('{"a": 1, "b": "x", "c": true, "d": null}', 'json'))).toEqual([
      'koma-syntax-setting-key',
      'koma-syntax-setting-number',
      'koma-syntax-setting-key',
      'koma-syntax-setting-string',
      'koma-syntax-setting-key',
      'koma-syntax-setting-bool',
      'koma-syntax-setting-key',
      'koma-syntax-setting-null',
    ])
    expect(sourceHtml('Document <- Page*', 'peg')).toBe('Document &lt;- Page*')
  })
})
