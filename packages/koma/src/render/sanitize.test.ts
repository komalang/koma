// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import { buildDeck } from '../core/model/deck'
import { renderSlide } from './slide'

const render = (markdown: string) => {
  const slide = buildDeck(markdown).slides[0]
  if (!slide) throw new Error('no slide')
  return renderSlide(slide, { base: 'https://example.com/decks/talk.md' })
}

describe('raw HTML is sanitised and drawn', () => {
  it('RND-002: removes elements that could restyle or take over the app', () => {
    const html = render(
      '<style>body { display: none }</style>\n\n<form action="https://example.com"><input name="q"><button>Go</button></form>',
    )
    expect(html).not.toMatch(/<style|<form|<input|<button/i)
  })

  it('RND-002: an HTML comment in Koma text is text, drawn as written and never as markup', () => {
    const html = render('before <!-- a private note --> after\n\n<!--\nblock note\n-->')
    expect(html).toContain('before &lt;!-- a private note --&gt; after')
    expect(html).toContain('block note')
    expect(html).not.toContain('<!--')
  })
})
