// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import { applyChanges, formatKoma } from '../core/lang/format'
import { buildDeck } from '../core/model/deck'
import { checkThemeCss } from '../core/model/themes/theme-css'
import { imageOnly } from './page'
import { readBundledCss } from './read-css.test-util'
import { renderSlide } from './slide'

const research =
  '===\ntitle: Spin echoes\nlang: en\n===\n\n+++\n\n[label: Background]\n[title: Why *echoes*]\n[main:\n  Explicit body text:\n\n  - one\n  - two\n]\n\n[box #n1 .tint x=60% y=70% w=30%: A free note with $x^2$]\n"""\nNot drawn.\n"""\n\n+++\n\n[title: Two columns]\n[main:\n  [col weight=2:\n    ## Left\n    ![a figure](fig.png)\n  ]\n  [col: Right]\n]\n\n+++\n---\nlayout: cover\n---\n[title x=10% y=40% w=80% h=20%: Thanks]\n[subtitle: Questions]\n'

const slides = buildDeck(research, undefined).slides

it('LANG-004: unfinished note content never appears in audience HTML or attributes', () => {
  for (const notes of ['"""\nPRIVATE_MARKER', '""" x\nPRIVATE_MARKER [unfinished]']) {
    const deck = buildDeck(
      `[title: Public]\n${notes}
+++

[title: Next]
`,
      undefined,
      {},
    )
    expect(deck.findings.some((f) => f.level === 'error')).toBe(true)
    const html = deck.slides.map((s) => renderSlide(s)).join('')
    expect(html).not.toContain('PRIVATE_MARKER')
    expect(html).toContain('Next')
  }
})

it('BOX-003: each inline formula retains its own source position across pages and nested markup', () => {
  const source =
    '[title: First]\n+++\n\n[main:\n  $x$ then **$x$** and [$y$](https://example.org).\n]\n'
  const slide = buildDeck(source, undefined).slides[1]
  if (!slide) throw new Error('Expected the second slide')
  const html = renderSlide(slide)
  const mathEnds = [...html.matchAll(/<span class="math" data-tex-end="(\d+)"/g)].map((match) =>
    Number(match[1]),
  )
  const text = slide.content.text
  const first = text.indexOf('$x$')
  const second = text.indexOf('$x$', first + 1)
  const third = text.indexOf('$y$')
  expect(mathEnds).toEqual([first + 2, second + 2, third + 2])
})

it('BOX-003: inline math positions survive one-line bodies and document settings', () => {
  const source =
    '===\ntitle: Fictional\ntheme: report\n===\n[title: Model]\n[main: Model $\\frac{\\alpha}{2}=\\sqrt{x}$ and uncertainty.]\n'
  const slide = buildDeck(source, undefined).slides[0]
  if (!slide) throw new Error('Expected the first slide')
  const text = slide.content.text
  const end = text.indexOf('$', text.indexOf('$') + 1)
  expect(end).toBeGreaterThan(0)
  expect(renderSlide(slide)).toContain(`data-tex-end="${end}"`)
})

it('BOX-003: display math edit positions end before Koma indentation and closing fences', () => {
  for (const [source, tex] of [
    ['[main:\n  $$\n  \\frac{1}{2}\n  $$\n]\n', '\\frac{1}{2}'],
    ['[main:\r\n  $$\r\n  \\sqrt{x}\r\n  $$\r\n]\r\n', '\\sqrt{x}'],
    ['[main: $$x+y$$]\n', 'x+y'],
    ['[box:\n  [box:\n    $$\n    a+b\n    $$\n  ]\n]\n', 'a+b'],
  ] as const) {
    const slide = buildDeck(source, undefined).slides[0]
    if (!slide) throw new Error('Expected a slide')
    const html = renderSlide(slide)
    const end = slide.content.text.indexOf(tex) + tex.length
    expect(end).toBeGreaterThanOrEqual(tex.length)
    expect(html).toContain(`data-tex-end="${end}"`)
  }
})

describe('drawing Koma text', () => {
  it('LANG-008, LYT-005: what the page holds without x or y is drawn in the page area, as no body', () => {
    for (const layout of ['cover', 'section', 'content', 'blank']) {
      const source = `+++
---
layout: ${layout}
---
[col: Left]
[col: Right]
`
      const deck = buildDeck(source, undefined)
      const slide = deck.slides[0]
      if (!slide) throw new Error('Expected a page')
      const host = document.createElement('div')
      host.innerHTML = renderSlide(slide)
      // No body is made of it: no element, no body slot, no source range of its own.
      expect(
        host.querySelector(
          '[data-slot="main"], [data-tag="main"], [data-slot="body"], [data-tag="body"]',
        ),
      ).toBeNull()
      const flow = host.querySelector('.koma-page-flow')
      expect(flow?.hasAttribute('data-from')).toBe(false)
      // It fills the page's body band on every layout, never a frame's place (THM-023).
      expect(flow?.parentElement?.classList.contains('koma-page-body')).toBe(true)
      expect(flow?.parentElement?.parentElement?.tagName).toBe('SECTION')
      expect(flow?.getAttribute('style') ?? '').not.toMatch(/width|height|top|left/)
      expect(flow?.querySelectorAll('[data-tag="col"]')).toHaveLength(2)
    }
  })

  it('RND-002: each page draws its komas where the file places them', async () => {
    const html = slides.map((slide) => renderSlide(slide))
    await expect(`${html.join('\n')}\n`).toMatchFileSnapshot('__golden__/koma.html')
  })

  it('LANG-009: a theme rule that places a slot does not move the koma', () => {
    const theme = checkThemeCss(
      '[data-slot="title"] { top: 0 !important; left: 0 !important; width: 10px; margin: 99px }',
      'odd',
    )
    document.head.innerHTML = `<style>${theme.css}</style>`
    document.body.innerHTML = `<div data-deck-theme="odd">${renderSlide(slides[0] ?? slides[1] ?? (undefined as never))}</div>`
    const title = document.querySelector<HTMLElement>('.koma[data-slot="title"]')
    if (!title) throw new Error('no title')
    const style = getComputedStyle(title)
    expect([style.left, style.top, style.width, style.marginTop]).toEqual([
      '96px',
      '99.036px',
      '1728px',
      '0px',
    ])
  })

  it('LANG-002: the page carries the language of the deck', () => {
    expect(renderSlide(slides[0] ?? (undefined as never))).toContain('lang="en"')
  })

  it('LANG-019: a formatted deck draws the same, but for where things were written', () => {
    // Each change must find what it changes, so none silently does nothing.
    const messy = (
      [
        ['[label: Background]', '[label   :Background]  '],
        ['[title: Why *echoes*]', '[title   : Why *echoes*]'],
        ['[box #n1 .tint x=60% y=70% w=30%: A', '[box #n1 .tint   x=60%\ty=70% w=30% : A'],
        ['+++\n---\nlayout: cover\n---', '+++\n---\nlayout: cover\n---'],
        ['[col weight=2', '[col   weight=2  '],
        ['[title x=10% y=40% w=80% h=20%: Thanks]', '[title x=10%  y=40% w=80% h=20% : Thanks]  '],
      ] as const
    ).reduce((text, [from, to]) => {
      expect(text).toContain(from)
      return text.replace(from, to)
    }, research)
    const formatted = applyChanges(messy, formatKoma(messy).changes)
    expect(formatted).toBe(applyChanges(research, formatKoma(research).changes))
    const drawn = (text: string) =>
      buildDeck(text, undefined)
        .slides.map((slide) => renderSlide(slide))
        .join('\n')
        .replace(/ data-(?:(?:slide-)?(?:from|to)|tex-end)="\d+"/g, '')
    expect(drawn(formatted)).toBe(drawn(messy))
  })

  it('LANG-008: a koma inside another, written with x or y, is drawn there, in percent of it', () => {
    const page = buildDeck(
      '+++\n\n[box #card x=10% y=10% w=40% h=40%:\n## Step\n[box #memo x=25% y=50% w=50% h=20%: Check]\n[box #flow: In the flow]\n]\n',
      undefined,
      {},
    ).slides[0]
    if (!page) throw new Error('no page')
    document.body.innerHTML = renderSlide(page)
    const memo = document.querySelector<HTMLElement>('.koma#memo')
    const flow = document.querySelector<HTMLElement>('.koma#flow')
    if (!memo || !flow) throw new Error('not drawn')
    expect([memo.style.position, memo.style.left, memo.style.top, memo.style.width]).toEqual([
      'absolute',
      '25%',
      '50%',
      '50%',
    ])
    expect(memo.style.height).toBe('20%')
    // One without a place stays in its parent's flow.
    expect(flow.style.position).toBe('')
    // What the card holds is in a box of its content, which the memo's % are of (LANG-004).
    const content = memo.parentElement
    expect(content?.className).toBe('koma-content')
    expect(content?.parentElement?.id).toBe('card')
    expect(content?.style.position).toBe('relative')
    expect(flow.parentElement).toBe(content)
  })

  it('LANG-004: a koma with nothing placed freely in it has no content box', () => {
    const page = buildDeck(
      '+++\n\n[box #card x=10% y=10% w=40%:\n## Step\n[box #flow: In the flow]\n]\n',
      undefined,
      {},
    ).slides[0]
    if (!page) throw new Error('no page')
    expect(renderSlide(page)).not.toContain('koma-content')
  })
})

describe('the language of a Koma page', () => {
  it('LANG-020, LANG-011: a page drawn in its own language, its emphasis as that language has it', () => {
    const deck = buildDeck(
      '===\nlang: en\n===\n+++\n---\nlang: ja\n---\n[main: *強調*]\n',
      undefined,
      {},
    )
    expect(deck.slides[0] ? renderSlide(deck.slides[0]) : '').toContain('lang="ja"')
  })

  it.each(['ja', 'en'])(
    'LANG-011: language %s keeps single, double, and triple emphasis distinct',
    (lang) => {
      const deck = buildDeck(
        `===\nlang: ${lang}\n===\n\n+++\n\n[title: Fictional]\n[main: A. Example *et al.*, *日本語の強調*, **Strong only**, and ***Bold and italic***.]\n`,
        undefined,
        {},
      )
      const slide = deck.slides[0]
      if (!slide) throw new Error('no page')
      const style = document.createElement('style')
      style.textContent = readBundledCss('packages/koma/src/render/slide.css')
      const fixture = document.createElement('div')
      fixture.innerHTML = renderSlide(slide)
      document.head.append(style)
      document.body.append(fixture)
      try {
        expect(style.sheet?.cssRules.length).toBeGreaterThan(0)
        expect(fixture.querySelector('.slide')?.getAttribute('lang')).toBe(lang)
        for (const [selector, label, fontStyle, fontWeight] of [
          ['em', 'et al.', 'italic', '400'],
          ['em', '日本語の強調', 'italic', '400'],
          ['strong', 'Strong only', 'normal', '700'],
          ['strong em, em strong', 'Bold and italic', 'italic', '700'],
        ] as const) {
          const selected = [...fixture.querySelectorAll(selector)].find(
            (element) => element.textContent === label,
          )
          expect(selected, label).toBeDefined()
          if (!selected) throw new Error(`No rendered emphasis for ${label}`)
          const computed = getComputedStyle(selected)
          expect(computed.fontStyle, label).toBe(fontStyle)
          expect(computed.fontWeight, label).toBe(fontWeight)
        }
      } finally {
        fixture.remove()
        style.remove()
      }
    },
  )
})

describe('footnotes on Koma pages', () => {
  it('LANG-024: the notes are drawn at the foot of the page; a mark with no note is drawn as written', () => {
    const deck = buildDeck('+++\n\n[title: T]\n[main: A.[^1] B.[^2]]\n\n[^1]: One.\n', undefined)
    const html = deck.slides[0] ? renderSlide(deck.slides[0]) : ''
    expect(html).toContain('<span class="footnote-ref">1</span>')
    expect(html).toContain('[^2]')
    expect(html).toMatch(
      /data-slot="references"><p class="footnote"[^>]*><span class="footnote-label" data-footnote-id="1">1<\/span><span class="footnote-text"[^>]*>&#160;One\.<\/span><\/p>/,
    )
  })
})

describe('page numbers on Koma pages', () => {
  it('LANG-002, THM-024: a page that shows its number draws it in the footer band, and only then', () => {
    const deck = buildDeck(
      '===\npaginate: true\n===\n+++\n---\npaginate: false\n---\n[title: T]\n\n+++\n\n[title: A]\n',
      undefined,
      {},
    )
    const [cover, page] = deck.slides
    expect(page && renderSlide(page)).toContain(
      '<div class="koma-page-footer with-counter" data-band="footer"><div class="page-counter"><span class="value" data-value="page">2</span><span class="value" data-value="pages"> / 2</span></div></div>',
    )
    expect(cover && renderSlide(cover)).not.toContain('data-value="page"')
  })
})

describe('Koma pages in HTML (LANG-017)', () => {
  const headings =
    '===\ntitle: Moths\n===\n+++\n\n[label: Results]\n[title: Fewer under *warm* light]\n[subtitle: A summer of counts]\n[main:\n# Counts\nWarm lamps drew fewer moths.\n> # Quoted\n]\n[box x=50% y=50% w=40%:\n## By week\n[box .tint:\n# Note\n]\n]\n'
  const page = renderSlide(buildDeck(headings, undefined).slides[0] ?? (undefined as never))

  /** The page's own elements, in the order they are drawn: tag, role and range. */
  const drawn = (html: string) => {
    document.body.innerHTML = html
    // The page's elements stand in its body band (THM-023).
    const section = document.querySelector('section > .koma-page-body')
    const own = [...(section?.children ?? [])]
    return own.map((e) =>
      [e.tagName.toLowerCase(), e.getAttribute('data-tag') ?? e.getAttribute('data-slot')]
        .concat(
          e.tagName === 'HGROUP'
            ? [...e.children].map((c) => `${c.tagName.toLowerCase()}:${c.getAttribute('data-tag')}`)
            : [],
        )
        .filter(Boolean)
        .join(' '),
    )
  }
  const drawPage = (source: string) =>
    renderSlide(buildDeck(source, undefined).slides[0] ?? (undefined as never))

  it('LANG-017, LANG-007: a cover keeps separate div shells and inner semantic text', () => {
    const cover = drawPage(
      '+++\n---\nlayout: cover\n---\n[title: T]\n[subtitle: S]\n[authors: A, B]\n[affiliations: X]\n[date: D]\n',
    )
    expect(drawn(cover)).toEqual([
      'div title',
      'div subtitle',
      'div authors',
      'div affiliations',
      'div date',
    ])
    expect(cover.match(/<h\d[ >]/g)).toEqual(['<h2 '])
  })

  it('LANG-017: stable shells own identity and geometry; the title contains its h2', () => {
    expect(page.match(/<h\d[ >]/g)).toEqual(['<h2 ', '<h3 ', '<h3 ', '<h4 ', '<h3 '])
    expect(drawn(page)).toEqual(['div label', 'div title', 'div subtitle', 'div main', 'div box'])
    const title = document.querySelector('[data-tag="title"]')
    // The stable shell owns identity and placement; the semantic heading owns the body range.
    expect(title?.className).toBe('box koma')
    const slide = buildDeck(headings, undefined).slides[0]
    const box = slide?.content.boxes.find((b) => b.koma?.slot === 'title')
    const line = box?.blocks[0]
    const range = (e: Element | null | undefined) =>
      [e?.getAttribute('data-from'), e?.getAttribute('data-to')].map(Number)
    expect(range(title)).toEqual([box?.from, box?.to])
    expect(title?.getAttribute('style')).toContain('position:absolute!important')
    expect(title?.firstElementChild?.tagName).toBe('H2')
    expect(range(title?.firstElementChild)).toEqual([line?.from, line?.to])
    expect(title?.firstElementChild?.className).toBe('')
    expect(title?.textContent).toBe('Fewer under warm light')
  })

  it('LANG-017: a lone title keeps its div shell; parts remain siblings', () => {
    expect(drawn(drawPage('+++\n\n[title: Alone]\n[main: Text.]\n'))).toEqual([
      'div title',
      'div main',
    ])
    expect(drawn(drawPage('+++\n\n[label: K]\n[main: Text.]\n[title: T]\n'))).toEqual([
      'div label',
      'div main',
      'div title',
    ])
  })

  it('LANG-005: phrasing slots retain authored whitespace after their syntax separator', () => {
    drawn(drawPage('+++\n\n[title:  Heading ]\n[label:   Label]\n'))
    expect(document.querySelector('[data-tag="title"]')?.textContent).toBe(' Heading ')
    expect(document.querySelector('[data-tag="label"]')?.textContent).toBe('  Label')
  })

  it('LANG-017: complex title retains all flow content without a fabricated heading', () => {
    const html = drawPage('+++\n\n[title:\nResults\n\n- one\n- two\n]\n[subtitle: S]\n')
    expect(drawn(html)).toEqual(['div title', 'div subtitle'])
    expect(document.querySelector('[data-tag="title"] > h2')).toBeNull()
    expect(document.querySelector('[data-tag="title"]')?.textContent).toBe('Resultsone' + 'two')
    // An empty title is no heading.
    expect(drawn(drawPage('+++\n\n[title:]\n'))).toEqual(['div title'])
  })

  it.each([
    'First\n\nSecond',
    '| A | B |\n| --- | --- |\n| 1 | 2 |',
    'First\n[box #child: Nested]\nLast',
  ])('LANG-017: complex title has no invalid semantic nesting or duplicated owner: %s', (body) => {
    drawn(drawPage(`[title #outer:\n${body}\n]\n`))
    expect(document.querySelectorAll('#outer')).toHaveLength(1)
    expect(document.querySelector('#outer')?.tagName).toBe('DIV')
    expect(document.querySelectorAll('h2, hgroup, p > div, p > ul')).toHaveLength(0)
    expect(document.querySelectorAll('#outer > .koma')).toHaveLength(
      body.includes('#child') ? 1 : 0,
    )
  })

  it('LANG-017: element headings start at h3 at any depth', () => {
    const drawn = [...page.matchAll(/<(h[3-6]) class="heading [^"]*"[^>]*>([^<]*)</g)]
    expect(drawn.map(([, tag, words]) => `${tag}: ${words}`)).toEqual([
      'h3: Counts',
      'h3: Quoted',
      'h4: By week',
      'h3: Note',
    ])
    expect(page).not.toMatch(/role="heading"|aria-level/)
  })

  it('LANG-011, LANG-017: page prose headings start at h3, as in an element; captions too', () => {
    drawn(
      drawPage(
        '# Prose\n\n## Detail\n\n###### Deepest\n\n[figure src=photo.png:\n  # Caption title\n  Caption text.\n]\n',
      ),
    )
    expect(document.querySelectorAll('h1, h2')).toHaveLength(0)
    expect(document.querySelector('h3.heading-1')?.textContent).toBe('Prose')
    expect(document.querySelector('h4.heading-2')?.textContent).toBe('Detail')
    // Each further mark is one level deeper, up to h6.
    expect(document.querySelector('h6.heading-6')?.textContent).toBe('Deepest')
    expect(document.querySelector('figcaption > h3')?.textContent).toBe('Caption title')
    expect(document.querySelector('figcaption > p')?.textContent).toBe('Caption text.')
  })

  it('LANG-017: a heading at the page top level and one in an element are the same element', () => {
    const level = (koma: string) => {
      drawn(drawPage(koma))
      const heading = document.querySelector('.heading')
      return `${heading?.tagName.toLowerCase()} ${heading?.className}`
    }
    expect(level('# Same\n')).toBe('h3 heading heading-1')
    expect(level('[box:\n  # Same\n]\n')).toBe('h3 heading heading-1')
    expect(level('[title: A]\n\n# Same\n')).toBe('h3 heading heading-1')
    expect(level('## Same\n')).toBe('h4 heading heading-2')
    expect(level('[box:\n  ## Same\n]\n')).toBe('h4 heading heading-2')
  })

  /** The inline style of the koma with this id, as property: value pairs. */
  const styleOf = (html: string, id: string) => {
    document.body.innerHTML = html
    const style = document.getElementById(id)?.getAttribute('style') ?? ''
    return Object.fromEntries(
      style
        .split(';')
        .filter(Boolean)
        .map((part) => part.split(':').map((side) => side.replace('!important', '').trim())),
    )
  }

  it('LANG-008: a koma with neither x nor y gives no place to what it holds', () => {
    const html = drawPage(
      '+++\n---\nlayout: content\n---\n[box x=0 y=0:\n[box #outer:\n[box #inner: in]\n]\n]\n',
    )
    expect(styleOf(html, 'outer')).toEqual({})
    expect(styleOf(html, 'inner')).toEqual({})
  })
})

describe('a deck logo drawn (LANG-025)', () => {
  const draw = (source: string) =>
    renderSlide(buildDeck(source, undefined).slides[0] ?? (undefined as never))

  it('LANG-025: the logo is drawn at the top right, outside the heading group, with its alt as written', () => {
    const html = draw(
      '===\nlogo: figs/lab.svg\nlogo-alt: Echo Lab\n===\n[label: K]\n[title: T]\n[subtitle: S]\n',
    )
    document.body.innerHTML = html
    const logo = document.querySelector('[data-slot="logo"]') as HTMLElement
    expect(logo.closest('hgroup')).toBeNull()
    expect(logo.style.left).toBe('80%')
    expect(logo.style.width).toBe('15%')
    expect(logo.querySelector('img')?.getAttribute('src')).toBe('figs/lab.svg')
    expect(logo.querySelector('img')?.getAttribute('alt')).toBe('Echo Lab')
    expect(document.querySelector('hgroup')).toBeNull()
  })

  it('LANG-025: an alt written empty is drawn empty, one not written is left out; no logo, no place', () => {
    document.body.innerHTML = draw('===\nlogo: figs/lab.svg\nlogo-alt: ""\n===\n[title: T]\n')
    expect(document.querySelector('[data-slot="logo"] img')?.getAttribute('alt')).toBe('')
    document.body.innerHTML = draw('===\nlogo: figs/lab.svg\n===\n[title: T]\n')
    expect(document.querySelector('[data-slot="logo"] img')?.hasAttribute('alt')).toBe(false)
    document.body.innerHTML = draw('+++\n\n[title: T]\n')
    expect(document.querySelector('[data-slot="logo"]')).toBeNull()
  })
})

it('BOX-001: canonical explicit-body images remain nontext without relying on rendered resource availability', () => {
  const source = '[title: Diagram]\n[main:\n![diagram](a.svg)\n\nCaption ![diagram](a.svg)\n]\n'
  const flow = buildDeck(source, undefined).slides[0]?.content.boxes.find(
    (b) => b.koma?.slot === 'main',
  )?.blocks
  expect(flow?.map((block) => imageOnly(block.node))).toEqual([true, false])
})

it('LANG-008, LAY-006: only image-only free boxes receive image geometry styling', () => {
  const source =
    '[box #picture x=10% y=30% w=40%: ![a](a.svg)]\n[box #mixed x=5% y=5% w=40%: Caption ![a](a.svg)]\n[main: ![a](a.svg)]\n[box #parent x=5% y=5% w=80% h=80%:\n[box #child x=5% y=5% w=40%: ![a](a.svg)]\n]\n'
  const host = document.createElement('div')
  const slide = buildDeck(source, undefined).slides[0]
  if (!slide) throw new Error('Missing image fixture page')
  host.innerHTML = renderSlide(slide)
  expect(host.querySelector('#picture')?.classList.contains('koma-image')).toBe(true)
  expect(host.querySelector('#child')?.classList.contains('koma-image')).toBe(true)
  expect(host.querySelector('#mixed')?.classList.contains('koma-image')).toBe(false)
  expect(host.querySelector('[data-slot="main"]')?.classList.contains('koma-image')).toBe(false)
  expect(host.querySelector('#parent')?.classList.contains('koma-image')).toBe(false)
})

it('LANG-006: an unknown element draws its content, children and footnotes as a plain box while defined tags render as themselves', () => {
  const source =
    '[title: Public]\n[main: Safe]\n[lab-theorem x=1% y=2% w=30% h=40%:\n  HIDDEN_TEXT\n  [box: HIDDEN_CHILD]\n  [^secret]: HIDDEN_FOOTNOTE\n]\n'
  const deck = buildDeck(source, undefined)
  const html = deck.slides.map((slide) => renderSlide(slide)).join('')
  expect(html).toContain('Public')
  for (const drawn of ['HIDDEN_TEXT', 'HIDDEN_CHILD', 'HIDDEN_FOOTNOTE'])
    expect(html).toContain(drawn)
  expect(html).not.toContain('data-tag="lab-theorem"')
  expect(deck.findings).toContainEqual(
    expect.objectContaining({ code: 'unknown-tag', level: 'error' }),
  )
  // A plain box with no place: its position, size and look are set aside, and it has no source
  // range, so the canvas cannot select or move it; the source corrects it.
  const host = document.createElement('div')
  host.innerHTML = html
  const plain = [...host.querySelectorAll<HTMLElement>('.koma[data-tag="box"]')].find((box) =>
    box.textContent?.includes('HIDDEN_TEXT'),
  )
  expect(plain?.hasAttribute('data-from')).toBe(false)
  // Drawn as `[box: …]` is at the page's flow, not at x=1% (19.2px) with w=30% (576px).
  expect(plain?.getAttribute('style') ?? '').not.toMatch(/left:19\.2px|width:576px/)
  const defined = buildDeck(source, undefined, {
    komaLayouts: { content: { 'lab-theorem': [1, 2, 30, 40] } },
    komaTags: { 'lab-theorem': { extends: 'box' } },
  })
  expect(defined.findings.some((finding) => finding.code === 'unknown-tag')).toBe(false)
  expect(defined.slides.map((slide) => renderSlide(slide)).join('')).toContain('HIDDEN_TEXT')
})

it('Koma rotation is retained in rendered HTML', () => {
  const deck = buildDeck('[box x=10% y=20% w=40% rotate=30: Fictional]\n', undefined)
  const slide = deck.slides[0]
  if (!slide) throw new Error('No slide')
  expect(renderSlide(slide)).toContain('transform:rotate(30deg)!important')
})

it('LANG-004, FP-017: a box draws the padding written on one side over its padding, in order', () => {
  const source =
    '+++\n\n[box x=10% y=10% w=40% h=20% style="padding: 8px; padding-left: 32px":\n  A\n]\n[callout x=10% y=50% w=40% h=20% style="padding: 8px; padding-left: 24px":\n  B\n]\n'
  const slide = buildDeck(source, undefined).slides[0]
  if (!slide) throw new Error('Expected the first slide')
  const html = renderSlide(slide)
  expect(html).toContain('padding:8px;padding-left:32px')
  // The callout's marker column stays inside the side's own padding (LANG-028).
  expect(html).toContain('padding-inline-start:calc(24px + var(--koma-marker-column))')
})

it('LYT-014: the cover draws an explicit figure without placing a legacy image', () => {
  const source =
    '---\nlayout: cover\nimage: legacy-cover.png\n---\n[title: A fictional cover]\n[figure #photo src="cover-photo.png" alt="Fictional photograph": ]\n'
  const slide = buildDeck(source, undefined).slides[0]
  if (!slide) throw new Error('Expected a cover page')
  const host = document.createElement('div')
  host.innerHTML = renderSlide(slide)
  expect(host.querySelector('#photo img')?.getAttribute('src')).toBe('cover-photo.png')
  expect(host.querySelector('[src="legacy-cover.png"]')).toBeNull()
})
