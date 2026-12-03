// @vitest-environment jsdom
import { expect, it } from 'vitest'
import { buildDeck, type Slide } from '../core/model/deck'
import { requireMath } from './math/math-dom'
import { renderNotes } from './notes'
import { renderSlide } from './slide'

/** Notes rendering receives body ranges, not a second slide document. */
function noteSlide(...bodies: string[]): Slide {
  const slide = buildDeck('[title: Audience]\n', undefined).slides[0]
  if (!slide) throw new Error('Missing fixture slide')
  const text = bodies.join('\n\n')
  let from = 0
  return {
    ...slide,
    content: {
      ...slide.content,
      text,
      notes: bodies.map((body) => {
        const start = from
        from += body.length + 2
        return {
          from: start,
          to: start + body.length,
          body: { from: start, to: start + body.length },
        }
      }),
    },
  }
}
function htmlOf(text: string) {
  const element = document.createElement('div')
  element.innerHTML = text
  return element
}

it('TBL-006, PRS-002: notes render one-column tables with independent optional edge pipes', () => {
  for (const header of ['| Name', 'Name |', '| Name |']) {
    for (const mark of ['---', ':---', ':---:', '---:']) {
      for (const delimiter of [mark, `| ${mark}`, `${mark} |`, `| ${mark} |`]) {
        const source = `${header}\n${delimiter}\n| **Alice**\nBob |`
        const slide = noteSlide(source)
        const before = structuredClone(slide)
        const dom = htmlOf(renderNotes(slide))
        expect(dom.querySelector('th')?.textContent, source).toBe('Name')
        expect(
          [...dom.querySelectorAll('td')].map((cell) => cell.textContent),
          source,
        ).toEqual(['Alice', 'Bob'])
        expect(dom.querySelector('td strong')?.textContent).toBe('Alice')
        expect(slide).toEqual(before)
      }
    }
  }
})

it('TBL-006, PRS-002: table rows count escaped pipes by complete slash pairs', () => {
  const dom = htmlOf(renderNotes(noteSlide('| Name\n---\n| a\\\\|b\n| c\\|d')))
  expect(
    [...dom.querySelectorAll('tr')].map((row) =>
      [...row.querySelectorAll('th,td')].map((cell) => cell.textContent),
    ),
  ).toEqual([['Name'], ['a\\', 'b'], ['c|d']])
})

it('PRS-002, LANG-004: notes are content, never page metadata, slots or masters', () => {
  const html = renderNotes(
    noteSlide(
      '---\nlayout: section\n---\n\n# Note heading\n\n::body::\n\n:::slot {name=title}\nKeep this literal.\n:::\n\n---master: base\n',
    ),
  )
  const dom = htmlOf(html)
  expect(dom.querySelector('h1')?.textContent).toBe('Note heading')
  expect(dom.textContent).toContain('layout: section')
  expect(dom.textContent).toContain('::body::')
  expect(dom.textContent).toContain(':::slot {name=title}')
  expect(dom.textContent).toContain('Keep this literal.')
  expect(dom.textContent).toContain('---master: base')
  expect(dom.querySelector('hr')).not.toBeNull()
  expect(dom.querySelector('[data-slot], [data-placed], .slot, .page-counter')).toBeNull()
})

it('PRS-002: empty and multiple notes retain reading order without changing their source', () => {
  expect(renderNotes(noteSlide('', ' \r\n '))).toBe('')
  const slide = noteSlide('First **bold**\r\ncontinued', 'Second *emphasis*')
  const before = structuredClone(slide)
  const dom = htmlOf(renderNotes(slide))
  expect([...dom.querySelectorAll('p')].map((p) => p.textContent)).toEqual([
    'First bold\r\ncontinued'.replace('\r\n', '\n'),
    'Second emphasis',
  ])
  expect(dom.querySelector('strong')?.textContent).toBe('bold')
  expect(dom.querySelector('em')?.textContent).toBe('emphasis')
  expect(slide).toEqual(before)
})

it('PRS-002, FMT-020: lists, quotes, links, tables and footnotes keep body Markdown behavior', () => {
  const dom = htmlOf(
    renderNotes(
      noteSlide(
        '3. First\n   continuation\n   - Nested\n4. Second\n\n> Quote\n\n[Link](https://example.test "Title") and [^n] with [^missing].\n\n| A | B |\n| --- | --- |\n| one | two |\n\n[^n]: A **reference**\ncontinued note',
      ),
    ),
  )
  expect(dom.querySelector('ol')?.getAttribute('start')).toBe('3')
  expect(dom.querySelector('ol ul li')?.textContent).toContain('Nested')
  expect(dom.querySelector('ol')?.textContent).toContain('continuation')
  expect(dom.querySelector('blockquote')?.textContent).toContain('Quote')
  expect(dom.querySelector('a')?.getAttribute('href')).toBe('https://example.test')
  expect(dom.querySelector('a')?.getAttribute('title')).toBe('Title')
  expect(dom.querySelectorAll('td')).toHaveLength(2)
  expect(dom.querySelector('.footnote-ref')?.textContent).toBe('n')
  expect(dom.textContent).toContain('[^missing]')
  expect(dom.querySelector('.footnote')?.textContent).toContain('continued note')
  expect(dom.querySelector('.footnote strong')?.textContent).toBe('reference')
})

it('PRS-002, CODE-001: fenced and indented code and math stay content', async () => {
  const dom = htmlOf(
    renderNotes(
      noteSlide(
        'Inline $x^2$.\n\n$$\ny=2x\n$$\n\n```text\n---\n"""\n:::box\n```\n\n    indented <code>\n',
      ),
    ),
  )
  await requireMath(dom)
  expect(dom.querySelectorAll('.math-render[data-math-status="ready"] svg')).toHaveLength(2)
  expect([...dom.querySelectorAll('pre')].map((p) => p.textContent)).toEqual([
    '---\n"""\n:::box',
    'indented <code>',
  ])
  const unfinished = htmlOf(renderNotes(noteSlide('```text\nStill here\n---')))
  expect(unfinished.querySelector('pre')?.textContent).toBe('Still here\n---')
})

it('PRS-002, RND-006: standalone and inline images use the same resolver and HTML stays sanitized', () => {
  const dom = htmlOf(
    renderNotes(
      noteSlide(
        '![Standalone](figs/a.svg)\n\nInline ![Other](figs/b.svg).\n\n<img src="figs/a.svg" onerror="alert(1)"><script>bad()</script>\n\n[unsafe](javascript:alert(1))',
      ),
      { base: 'https://example.test/deck.koma', images: new Map([['figs/a.svg', 'blob:local-a']]) },
    ),
  )
  expect([...dom.querySelectorAll('img')].map((img) => img.getAttribute('src'))).toEqual([
    'blob:local-a',
    'https://example.test/figs/b.svg',
    'blob:local-a',
  ])
  expect(dom.querySelector('script, [onerror], a[href^="javascript:"]')).toBeNull()
  expect(dom.textContent).toContain('unsafe')
})

it('LANG-004, PRS-002: canonical triple-quote notes remain separate from audience HTML', () => {
  const source = '[title: Audience]\n"""\n## PRIVATE_MARKER\n\n- first\n- second\n"""\n'
  const deck = buildDeck(source, undefined)
  const slide = deck.slides[0]
  if (!slide) throw new Error('Missing canonical slide')
  const before = structuredClone(slide)
  expect(renderNotes(slide)).toContain('<h2>PRIVATE_MARKER</h2>')
  expect(renderSlide(slide)).not.toContain('PRIVATE_MARKER')
  expect(slide).toEqual(before)
})
