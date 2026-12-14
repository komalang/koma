import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { readText } from '../../text'
import { attr, type Node, nodes, pages, pct, text } from '../../tree'
import { PAGE_LAYOUT_FRAMES, slotsForPageLayout } from '../slot-placement'
import { readKomaTheme } from './koma-theme'

const read = (layout: string, body: string) => {
  const { tree, findings } = readText(`+++\n---\nlayout: ${layout}\n---\n\n${body}\n`)
  const page = pages(tree)[0] as Node
  const flow = nodes(page).find((k) => !k.src && text(k, 'role') === 'flow')
  return { page, flow, codes: findings.map((f) => [f.code, f.detail]) }
}
const split = (holder: Node | undefined) =>
  holder ? nodes(holder).find((k) => text(k, 'role') === 'split') : undefined

describe('LANG-008, LANG-023: what is written under a page without x or y', () => {
  it('cols on a blank page divide the page area, with nothing to report', () => {
    const { flow, codes } = read('blank', '[col: Left]\n[col: Right]')
    expect(codes).toEqual([])
    expect(flow?.src).toBeUndefined()
    expect(split(flow) && nodes(split(flow) as Node).map((k) => text(k, 'name'))).toEqual([
      'col',
      'col',
    ])
    // The flow is the whole page, which its padding keeps it inside; no body is made.
    expect(['x', 'y', 'w', 'h'].map((key) => attr(flow as Node, key))).toEqual(
      [0, 0, 100, 100].map(pct),
    )
  })

  it('beside a frame tag they are still drawn, and each is reported with where to put it', () => {
    const { flow, codes } = read('content', '[title: T]\n[col: Left]\n[image src="a.svg" alt="A":]')
    expect(flow && nodes(flow)).not.toHaveLength(0)
    expect(codes).toEqual([
      ['flow-over-slots', 'content>col'],
      ['flow-over-slots', 'content>figure'],
    ])
  })

  it('with x or y an element is free on the page: no flow and nothing to report', () => {
    const { flow, codes } = read('content', '[title: T]\n[col x=10% y=40%: Left]')
    expect(flow).toBeUndefined()
    expect(codes).toEqual([])
  })

  it('cols inside a body divide the body frame', () => {
    const { page, flow, codes } = read(
      'content',
      '[title: T]\n[main:\n  [col: Left]\n  [col: Right]\n]',
    )
    expect(codes).toEqual([])
    expect(flow).toBeUndefined()
    const body = nodes(page).find((k) => text(k, 'name') === 'main')
    expect(split(body) && nodes(split(body) as Node)).toHaveLength(2)
    expect(attr(body as Node, 'y')).toEqual(pct(PAGE_LAYOUT_FRAMES.content?.main?.[1] ?? 0))
  })

  it('LANG-024: the page flow ends above the references, as the body does', () => {
    const { page, flow, codes } = read('blank', '[col: Left.[^1]]\n[col: Right]\n\n[^1]: A note.')
    expect(codes).toEqual([])
    const references = nodes(page).find((k) => text(k, 'role') === 'references')
    const top = attr(references as Node, 'y')
    const tall = attr(flow as Node, 'h')
    if (top?.type !== 'length' || tall?.type !== 'length') throw new Error('Expected lengths')
    expect(tall.n).toBeLessThan(100)
    expect(tall.n).toBeLessThanOrEqual(top.n - 1)
  })
})

describe('LANG-008: bare text is a box written without brackets or a place', () => {
  const runs = (flow: Node | undefined) =>
    flow ? nodes(flow).filter((k) => k.generated === 'unplaced-text') : []

  it('a run is one box in the page flow, its paragraphs together, with nothing to report', () => {
    const { flow, codes } = read('blank', 'First paragraph.\n\nSecond paragraph.')
    expect(codes).toEqual([])
    const [run] = runs(flow)
    expect(runs(flow)).toHaveLength(1)
    expect(run && nodes(run).map((block) => block.head)).toEqual(['p', 'p'])
    // It is a plain box: no name, no place, no source brackets of its own.
    expect(run && [text(run, 'name'), attr(run, 'x'), attr(run, 'y'), run.src]).toEqual([
      undefined,
      undefined,
      undefined,
      undefined,
    ])
  })

  it('an element between runs ends one and starts the next, in written order', () => {
    const { flow } = read('blank', 'Before.\n[box .card: Card]\nAfter.')
    const held = flow ? nodes(flow) : []
    expect(held.map((k) => k.generated ?? text(k, 'class'))).toEqual([
      'unplaced-text',
      'card',
      'unplaced-text',
    ])
  })

  it('a comment inside a run keeps it one box; whitespace alone draws nothing', () => {
    expect(runs(read('blank', 'One.\n; a comment\nTwo.').flow)).toHaveLength(1)
    expect(runs(read('blank', '   \n\n').flow)).toHaveLength(0)
  })

  it('next to frame tags it is warned like any flow box; with none it is not', () => {
    expect(read('content', '[title: T]\nText.').codes).toEqual([['flow-over-slots', 'content>box']])
    expect(read('blank', 'Text.').codes).toEqual([])
  })

  it('notes, settings and footnote definitions keep their own meaning', () => {
    const { flow, page } = read('blank', '"""\nSpeaker only.\n"""\nShown.\n\n[^a]: A note.')
    const [run] = runs(flow)
    expect(run && nodes(run).map((block) => block.head)).toEqual(['p'])
    expect(nodes(page).some((k) => text(k, 'role') === 'notes')).toBe(true)
    expect(nodes(page).some((k) => text(k, 'role') === 'references')).toBe(true)
    // A run that only defines footnotes draws no box.
    expect(runs(read('blank', '[^a]: A note.').flow)).toHaveLength(0)
  })
})

describe('LANG-006, LANG-008: a line starting with `[` in bare text', () => {
  const drawn = (body: string) => {
    const { flow, codes } = read('blank', body)
    const runs = flow ? nodes(flow).filter((k) => k.generated === 'unplaced-text') : []
    return { said: JSON.stringify(runs), runs: runs.length, codes }
  }

  it('is drawn in the box when it reads as text', () => {
    const { said, runs, codes } = drawn('[1] Smith 2020.\n[NOTE] check this\nNext line.')
    expect(runs).toBe(1)
    for (const t of ['[1] Smith 2020.', '[NOTE] check this', 'Next line.'])
      expect(said).toContain(t)
    expect(codes).toEqual([])
    // An escaped bracket is text too.
    expect(drawn('\\[theorem: literal]').said).toContain('[theorem: literal]')
  })

  it('is left out, with its diagnostic, when it is a would-be element', () => {
    const half = drawn('Before.\n[ti\n')
    expect(half.said).toContain('Before.')
    expect(half.said).not.toContain('[ti')
    expect(half.codes).toEqual([['unclosed-element', '[ti']])

    const colon = drawn('Before.\n[title Koma]\nAfter.')
    expect(colon.said).not.toContain('title Koma')
    expect(colon.runs).toBe(2)
    expect(colon.codes).toEqual([['missing-colon', '[title Koma]']])
  })

  it('an unclosed element holds the rest of the page: none of it leaks into a box', () => {
    const { said, runs, codes } = drawn('Before.\n[main\nInside.\n\nMore inside.')
    expect(runs).toBe(1)
    expect(said).toContain('Before.')
    for (const t of ['[main', 'Inside.', 'More inside.']) expect(said).not.toContain(t)
    expect(codes).toEqual([['unclosed-element', '[main']])
  })
})

describe('LANG-010: a cover has no body frame', () => {
  it('its frames are the label, title, subtitle, authors, affiliations and date', () => {
    expect(slotsForPageLayout('cover')).toEqual([
      'label',
      'title',
      'subtitle',
      'authors',
      'affiliations',
      'date',
    ])
  })

  it('a body written on a cover is reported as any tag its frames lack', () => {
    const { codes } = read('cover', '[title: T]\n[main: Text]')
    expect(codes).toEqual([['slot-not-in-layout', 'cover>main']])
    const { codes: section } = read('section', '[title: T]\n[main: Text]')
    expect(section).toEqual([['slot-not-in-layout', 'section>main']])
  })
})

describe('LANG-008, LANG-023: flow-over-slots is where the flow area meets a written frame', () => {
  const themes = ['default', 'talk', 'report'] as const
  const themed = (name: string, body: string, settings = '') => {
    const theme = readKomaTheme(
      readFileSync(`packages/koma/src/core/themes/${name}/theme.koma`, 'utf8'),
    )
    const source = `===\ntheme: ${name}\n${settings}===\n+++\n${body}\n`
    return readText(source, theme.komaLayouts, theme.komaTags).findings.map((f) => [
      f.code,
      f.detail,
    ])
  }

  it('every built-in theme flows the page from its padding, so a written title meets the flow', () => {
    for (const theme of themes) {
      expect(themed(theme, '[title: T]\nText beside the title.'), theme).toEqual([
        ['flow-over-slots', 'content>box'],
      ])
      expect(themed(theme, '[title: T]\n[col: Left]\n[col: Right]'), theme).toEqual([
        ['flow-over-slots', 'content>col'],
        ['flow-over-slots', 'content>col'],
      ])
      // Without a written frame there is nothing to meet.
      expect(themed(theme, 'Text alone on the page.'), theme).toEqual([])
    }
  })

  it('a deck that moves its flow under the heading is not told (LANG-026)', () => {
    // Where each theme's body frame begins, under its title and subtitle.
    const tops = { default: 30, talk: 31, report: 29.56 }
    for (const theme of themes) {
      const css = `css: |\n  @layout content { page { padding-top: ${tops[theme]}% } }\n`
      const heading = theme === 'talk' ? '[title: T]' : '[title: T]\n[subtitle: S]'
      expect(themed(theme, `${heading}\nText.`, css), theme).toEqual([])
    }
  })

  it('a body written beside bare text overlaps the flow, which is said with where to put it', () => {
    for (const theme of themes)
      expect(themed(theme, '[title: T]\n[main: In the body]\nLoose text.'), theme).toEqual([
        ['flow-over-slots', 'content>box'],
      ])
  })

  it('the padding decides, not the frames: a deck that raises it under the title is told', () => {
    const css = 'css: |\n  @layout content { page { padding-top: 5% } }\n'
    expect(themed('default', '[title: T]\nText.', css)).toEqual([
      ['flow-over-slots', 'content>box'],
    ])
    // A heading written for itself where the flow is not, is not under it.
    expect(themed('default', '[title y=0 h=4%: T]\nText.', css)).toEqual([])
  })

  it('the default padding meets the default title frame, which is said', () => {
    expect(read('content', '[title: T]\nText.').codes).toEqual([['flow-over-slots', 'content>box']])
  })
})
