import { describe, expect, it } from 'vitest'
import { readText } from '../lang/text'
import { isContainer, type Node, nodes, pages, text } from '../lang/tree'
import { buildDeck as build, type Document, deckTitle } from './deck'

const buildDeck = (text: string, previous?: Document) => build(text, previous)

const research =
  '===\ntitle: Spin echoes\nsize: A4 landscape\ntheme: report\n===\n\n+++\n\n[label: Background]\n[title: Why echoes]\n[main: Plain text goes to the body.]\n\n[box .tint x=60% y=70% w=30%: A free note]\n"""\nSay why it matters.\n"""\n\n+++\n---\nlayout: cover\n---\n[title: Thanks]\n[subtitle: Questions]\n'

const komas = (n: Node): Node[] =>
  nodes(n).flatMap((c) => [...(isContainer(c) ? [c] : []), ...komas(c)])

it('SRC-016: page source includes settings while the content fragment is independently readable', () => {
  const source = '===\ntitle: Deck\n===\n+++\n---\nlayout: cover\n---\n[title: A]\n'
  const slide = buildDeck(source).slides[0]
  expect(slide).toBeDefined()
  if (!slide) throw new Error('Missing page')
  expect(source.slice(slide.settingsFrom, slide.to)).toContain('+++\n---\nlayout: cover\n---')
  expect(slide.content.text).toContain('[title: A]')
  expect(slide.content.text).not.toContain('layout: cover')
})

it('SRC-016: page source starts at each actual boundary and excludes document settings and CSS', () => {
  const source =
    '===\r\ntitle: Deck\r\ncss: |\r\n  .slide { color: red }\r\n===\r\n[title: First]\r\n+++\r\n\r\n[title: Second]\r\n+++\r\n---\r\nlayout: cover\r\n---\r\n[title: Third]\r\n'
  const slides = buildDeck(source).slides
  expect(slides).toHaveLength(3)
  expect(slides.map((slide) => source.slice(slide.source?.from, slide.source?.to))).toEqual([
    '[title: First]',
    '+++\r\n\r\n[title: Second]',
    '+++\r\n---\r\nlayout: cover\r\n---\r\n[title: Third]\r\n',
  ])
})

it('SRC-016: page source preserves empty pages, notes and incomplete settings', () => {
  // An unclosed --- keeps the rest of its page up to the next +++ (LANG-020).
  const source =
    '+++\n\n+++\n---\nlayout: "unfinished\n[title: A]\n+++\n\n[main: Text]\n"""\nNotes\n"""\n'
  const slides = buildDeck(source).slides
  expect(slides).toHaveLength(3)
  const snippets = slides.map((slide) => source.slice(slide.source?.from, slide.source?.to))
  expect(snippets[0]).toBe('+++\n')
  expect(snippets[1]).toBe('+++\n---\nlayout: "unfinished\n[title: A]')
  expect(snippets[2]).toContain('"""\nNotes\n"""')
})

describe('a deck from Koma text', () => {
  it("LANG-020: a page in its own language says so; the others take the deck's", () => {
    const deck = buildDeck(
      '===\nlang: en\n===\n+++\n\n[title: A]\n\n+++\n---\nlang: ja\n---\n[title: B]\n',
    )
    expect(deck.slides.map((s) => s.lang)).toEqual(['en', 'ja'])
    expect(deck.findings).toEqual([])
  })

  it('LANG-002: pages are numbered from 1; each shows its number when it or the deck says so', () => {
    const deck = buildDeck(
      '===\npaginate: true\n===\n+++\n---\nlayout: cover\npaginate: false\n---\n[title: T]\n\n+++\n\n[title: A]\n\n+++\n\n[title: B]\n',
    )
    expect(deck.slides.map((s) => [s.values?.page, s.values?.paginate])).toEqual([
      [1, false],
      [2, true],
      [3, true],
    ])
    // Without paginate no page shows its number.
    expect(buildDeck('+++\n\n[title: A]\n').slides[0]?.values?.paginate).toBe(false)
  })

  it('LANG-001: a Koma file builds a deck of its pages', () => {
    const deck = buildDeck(research)
    expect(deck.slides.map((s) => s.pageLayout)).toEqual(['content', 'cover'])
  })

  it('LANG-002: the text declares no language; a `#lang` line is page text', () => {
    // A `#lang` line declares nothing: it is the first page's text.
    const declared = buildDeck(`#lang koma 1\n${research.slice(research.indexOf('+++\n'))}`)
    expect(declared.slides).toHaveLength(3)
    expect(declared.slides[0]?.content.text).toBe('#lang koma 1')
  })

  it('LANG-002: settings give the deck its name, theme and page size; findings stay on the deck', () => {
    const deck = buildDeck(research)
    expect(deck.frontmatter.title).toBe('Spin echoes')
    expect(deck.frontmatter.data.title).toBe('Spin echoes')
    expect(deck.theme).toBe('report')
    expect(deck.page.print).toEqual({ width: '297mm', height: '210mm' })
    // Its size is paper, but it writes no kind: it is slides (PAGE-003).
    expect(deck.page.kind).toBe('slide')
    const odd = buildDeck('===\nsize: huge\n===\n+++\n\n[title: A]\n[title: B]')
    expect(odd.findings.map((f) => f.code)).toEqual(['bad-size', 'duplicate-slot'])
    expect(odd.slides[0]?.content.boxes.every((b) => b.problems.length === 0)).toBe(true)
  })

  it('SLD-010: a deck of Koma text is named by its name setting, else by its first title', () => {
    expect(deckTitle(buildDeck(research))).toBe('Spin echoes')
    expect(deckTitle(buildDeck('+++\n\n[label: K]\n\n+++\n\n[title: The *first* title]\n'))).toBe(
      'The first title',
    )
    expect(deckTitle(buildDeck('+++\nno title\n'))).toBe(undefined)
  })

  it('LANG-008: slots and explicit body are boxes in pixels; untagged text is not flow; notes remain notes', () => {
    const [first] = buildDeck(research).slides
    const boxes = first?.content.boxes ?? []
    expect(boxes.map((b) => b.koma?.slot ?? b.classes.join('.'))).toEqual([
      'label',
      'title',
      'main',
      'tint',
    ])
    const page = buildDeck(research).page
    const title = boxes[1]
    expect(title?.layout).toEqual({
      x: (5 * page.width) / 100,
      y: (9.17 * page.height) / 100,
      w: (90 * page.width) / 100,
      h: (7.78 * page.height) / 100,
    })
    // A free koma with no h is as tall as its content.
    expect(boxes[3]?.layout).toEqual({
      x: (60 * page.width) / 100,
      y: (70 * page.height) / 100,
      w: (30 * page.width) / 100,
    })
    expect(first?.content.flow).toEqual([])
    const body = boxes.find((b) => b.koma?.slot === 'main')
    expect(body?.blocks.map((b) => first?.content.text.slice(b.from, b.to))).toEqual([
      'Plain text goes to the body.',
    ])
    const note = first?.content.notes[0]
    expect(note && first.content.text.slice(note.body.from, note.body.to)).toBe(
      'Say why it matters.',
    )
  })

  it('LANG-008: every range is relative to its slide, where the file wrote it', () => {
    const deck = buildDeck(research)
    const written = komas(readText(research).tree).filter(
      (k) => k.src && text(k, 'role') !== 'page',
    )
    const boxes = deck.slides.flatMap((s) => s.content.boxes.map((b) => ({ slide: s, box: b })))
    for (const { slide, box } of boxes) {
      const k = written.find((w) => w.src?.head.from === slide.from + (box.head?.from ?? -1))
      expect(k?.src?.from).toBe(slide.from + box.from)
      expect(research.slice(slide.from + box.from, slide.from + box.to)).toBe(
        slide.content.text.slice(box.from, box.to),
      )
    }
    expect(boxes.length).toBe(6)
  })

  it('LANG-010: a line added to the body never moves the title', () => {
    const before = buildDeck(research).slides[0]?.content.boxes[1]?.layout
    const more = research.replace('Plain text', 'One more line.\n\nPlain text')
    expect(buildDeck(more).slides[0]?.content.boxes[1]?.layout).toEqual(before)
  })

  it('RND-014: a page whose text did not change keeps its content', () => {
    const deck = buildDeck(research)
    const next = buildDeck(research.replace('Questions', 'Any questions'), deck)
    expect(next.slides[0]?.content).toBe(deck.slides[0]?.content)
    expect(next.slides[1]?.content).not.toBe(deck.slides[1]?.content)
    // The layout on the +++ line places the slots, so changing it builds the page again.
    const recut = buildDeck(research.replace('+++\n---\nlayout: cover\n---', '+++'), next)
    expect(recut.slides[1]?.content).not.toBe(next.slides[1]?.content)
    expect(pages(readText(research).tree).length).toBe(2)
  })

  it("RND-014, LANG-025: a page is built again when the deck's layout or logo changes, though its own text does not", () => {
    const page = '+++\n\n[title: T]\n'
    const first = buildDeck(page)
    const logoOn = buildDeck(`===\nlogo: figs/lab.svg\nlogo-alt: Lab\n===\n${page}`, first)
    const roles = (deck: typeof first) =>
      nodes(deck.slides[0]?.content.root as Node).map((k) => text(k, 'role'))
    expect(roles(logoOn)).toContain('logo')
    const cover = buildDeck(`===\nlayout: cover\n===\n${page}`, logoOn)
    expect(cover.slides[0]?.pageLayout).toBe('cover')
    expect(roles(cover)).not.toContain('logo')
  })
})
