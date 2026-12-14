// @vitest-environment jsdom
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { highlightKoma } from './koma-syntax'

const sample =
  'title: Talk & more\n+++\n\n[title: A <b> & "c"]\n[box #memo .tint x=60 y=70: Check $x$]\n; a note\n'

/** The text an HTML string shows. */
const shown = (html: string) => {
  const el = document.createElement('pre')
  el.innerHTML = html
  return el.textContent
}

describe('highlightKoma', () => {
  it('LANG-018: shared token fixtures preserve every original character in static source samples', () => {
    const fixtures = JSON.parse(readFileSync('tests/fixtures/koma-syntax-tokens.json', 'utf8')) as {
      source: string
      tokens: [string, string][]
    }[]
    for (const { source, tokens } of fixtures) {
      const el = document.createElement('pre')
      el.innerHTML = highlightKoma(source)
      // HTML parsing normalizes CRLF; compare without losing source-byte coverage in the token fixture.
      expect(el.textContent).toBe(source.replaceAll('\r\n', '\n'))
      for (const tag of ['id', 'class', 'attr-name', 'attr-number', 'attr-string', 'separator']) {
        expect([...el.querySelectorAll(`.koma-syntax-${tag}`)].map((n) => n.textContent)).toEqual(
          tokens.filter(([t]) => t === tag).map(([, text]) => text),
        )
      }
    }
  })

  it('LANG-018: notes retain literal source and their own style without colouring the next page', () => {
    const source = '"""\nPrivate **literal** <words>\n+++\n\n[title: Visible]\n'
    const html = highlightKoma(source)
    expect(shown(html)).toBe(source)
    expect(html).toContain(
      '<span class="koma-syntax-notes">Private **literal** &lt;words&gt;</span>',
    )
    expect(html).not.toContain('koma-syntax-strong')
    expect(html).toContain('koma-source-title')
    expect(html).not.toContain('koma-syntax-notes koma-source-title')
  })
  it('LANG-018: shows Koma text as written, each tagged piece in a span with its class', () => {
    const html = highlightKoma(sample)
    expect(shown(html)).toBe(sample)
    expect(html).toContain('<span class="koma-syntax-name">title</span>')
    expect(html).toContain('<span class="koma-syntax-id">#memo</span>')
    expect(html).toContain('<span class="koma-syntax-attr-number">60</span>')
    expect(html).toContain('<span class="koma-syntax-math">$x$</span>')
    expect(html).toContain('<span class="koma-syntax-comment">; a note</span>')
    // Body text is not wrapped, and what is written is escaped.
    expect(html).toContain('A &lt;b&gt; &amp; &quot;c&quot;')
    expect(html).not.toContain('koma-syntax-text')
  })

  it('LANG-018: a bracket line that stays text, and an unclosed koma, show as text', () => {
    const html = highlightKoma('+++\n\n[TODO]\n[box x=1:\nmore\n')
    expect(html).not.toContain('koma-syntax-bracket')
    expect(shown(html)).toBe('+++\n\n[TODO]\n[box x=1:\nmore\n')
  })
})
