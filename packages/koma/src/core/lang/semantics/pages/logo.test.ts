import { describe, expect, it } from 'vitest'
import { readText } from '../../text'
import { attr, type Node, nodes, pages, text } from '../../tree'
import { logoOf } from './logo'

const findings = (src: string) =>
  readText(src).findings.map((f) => `${f.line} ${f.code}${f.detail ? ` ${f.detail}` : ''}`)
const logos = (src: string) => {
  const { tree } = readText(src)
  return pages(tree).map((page) => logoOf(tree, page))
}

describe('a deck logo (LANG-025)', () => {
  it('LANG-025: the deck sets the default; a page changes it, or hides it with none, for itself only', () => {
    const src = [
      '===',
      'logo: figs/lab.svg',
      'logo-alt: Echo Lab',
      '===',
      '[title: A]',
      '+++',
      '---',
      'logo: figs/other.svg',
      'logo-alt: Other group',
      '---',
      '[title: B]',
      '+++',
      '---',
      'logo: none',
      '---',
      '[title: C]',
      '+++',
      '',
      '[title: D]',
      '',
    ].join('\n')
    expect(logos(src)).toEqual([
      { src: 'figs/lab.svg', alt: 'Echo Lab' },
      { src: 'figs/other.svg', alt: 'Other group' },
      undefined,
      { src: 'figs/lab.svg', alt: 'Echo Lab' },
    ])
    expect(findings(src)).toEqual([])
  })

  it('LANG-025: none written nowhere, no logo and nothing said', () => {
    expect(logos('+++\n\n[title: A]\n')).toEqual([undefined])
    expect(findings('+++\n\n[title: A]\n')).toEqual([])
  })

  it('LANG-025: a new image never takes the old alt; a page may change only the alt of the one it takes', () => {
    const src = [
      '===',
      'logo: figs/lab.svg',
      'logo-alt: Echo Lab',
      '===',
      '[title: A]',
      '+++',
      '---',
      'logo: figs/other.svg',
      '---',
      '[title: B]',
      '+++',
      '---',
      'logo-alt: Echo Lab, in grey',
      '---',
      '[title: C]',
      '',
    ].join('\n')
    expect(logos(src)).toEqual([
      { src: 'figs/lab.svg', alt: 'Echo Lab' },
      { src: 'figs/other.svg', alt: undefined },
      { src: 'figs/lab.svg', alt: 'Echo Lab, in grey' },
    ])
    expect(findings(src)).toEqual(['8 missing-logo-alt logo'])
  })

  it('LANG-025: an alt written empty in quotes is decorative; one not written is said; a bare empty one is a bad value', () => {
    const deck = (alt: string) => `===\nlogo: figs/lab.svg\n${alt}===\n[title: A]\n`
    expect(logos(deck('logo-alt: ""\n'))).toEqual([{ src: 'figs/lab.svg', alt: '' }])
    expect(findings(deck('logo-alt: ""\n'))).toEqual([])
    expect(logos(deck("logo-alt: ''\n"))).toEqual([{ src: 'figs/lab.svg', alt: '' }])
    expect(findings(deck(''))).toEqual(['2 missing-logo-alt logo'])
    // Plain and empty is null in YAML, not an empty string: it is not taken as decorative.
    expect(findings(deck('logo-alt:\n'))).toEqual([
      '3 bad-value logo-alt',
      '2 missing-logo-alt logo',
    ])
    expect(findings('===\nlogo:\n===\n[title: A]\n')).toEqual(['2 bad-value logo'])
  })

  it('LANG-025: an alt with no image in effect is said, and makes no image', () => {
    const src =
      '===\nlogo-alt: Echo Lab\n===\n[title: A]\n+++\n---\nlogo: none\nlogo-alt: Hidden\n---\n[title: B]\n'
    expect(logos(src)).toEqual([undefined, undefined])
    expect(findings(src)).toEqual([
      '2 setting-not-applied logo-alt',
      '8 setting-not-applied logo-alt',
    ])
  })

  it('LANG-025: a comment alone is not a logo path', () => {
    const source = '===\nlogo: # no image yet\n===\n[title: A]\n'
    expect(logos(source)).toEqual([undefined])
    expect(findings(source)).toEqual(['2 bad-value logo'])
  })

  it('LANG-010, LANG-025: a blank page inherits and overrides the logo as any layout does', () => {
    const src = [
      '===',
      'logo: figs/lab.svg',
      'logo-alt: Echo Lab',
      '===',
      '---',
      'layout: blank',
      '---',
      '[box x=10% y=10%: A]',
      '+++',
      '---',
      'layout: blank',
      'logo: figs/other.svg',
      'logo-alt: Other group',
      '---',
      '[box x=10% y=10%: B]',
      '',
    ].join('\n')
    expect(logos(src)).toEqual([
      { src: 'figs/lab.svg', alt: 'Echo Lab' },
      { src: 'figs/other.svg', alt: 'Other group' },
    ])
    expect(findings(src)).toEqual([])
  })

  it('LANG-010, LANG-025: logo: none drops the logo on a blank page', () => {
    const src =
      '===\nlogo: figs/lab.svg\nlogo-alt: Echo Lab\n===\n---\nlayout: blank\nlogo: none\n---\n[box x=10% y=10%: A]\n'
    expect(logos(src)).toEqual([undefined])
    expect(findings(src)).toEqual([])
  })
})

describe('a logo placed by the layout (LANG-025)', () => {
  const page = (src: string, n = 1) => pages(readText(src).tree)[n - 1] as Node
  const frame = (k: Node | undefined) =>
    (['x', 'y', 'w', 'h'] as const).map((key) => {
      const v = attr(k as Node, key)
      return v?.type === 'length' ? `${v.n}${v.unit}` : undefined
    })
  const slot = (p: Node, name: string) => nodes(p).find((k) => text(k, 'name') === name)
  const deck = (body: string) => `===\nlogo: figs/lab.svg\nlogo-alt: Echo Lab\n===\n${body}`

  it('LANG-025: the layout takes the top-right place first; the headings that would meet it end before it', () => {
    const p = page(deck('[label: K]\n[title: T]\n[subtitle: S]\n[main: Body.]\n'))
    expect(frame(slot(p, 'logo'))).toEqual(['80%', '5.19%', '15%', '11.76%'])
    expect(frame(slot(p, 'label'))).toEqual(['5%', '5.19%', '72%', '2.87%'])
    expect(frame(slot(p, 'title'))).toEqual(['5%', '9.17%', '72%', '7.78%'])
    // The subtitle and the body are below it: as wide as ever.
    expect(frame(slot(p, 'subtitle'))).toEqual(['5%', '18.43%', '90%', '5%'])
    expect(frame(slot(p, 'main'))).toEqual(['5%', '27.78%', '90%', '60.19%'])
    const img = nodes(slot(p, 'logo') as Node)[0]
    expect([img?.head, text(img as Node, 'src'), text(img as Node, 'alt')]).toEqual([
      'img',
      'figs/lab.svg',
      'Echo Lab',
    ])
  })

  it('LANG-025: the same place on a cover, a section, content and blank pages; a page with no logo keeps its headings whole', () => {
    for (const layout of ['cover', 'section', 'content', 'blank']) {
      const p = page(
        deck(`+++
---
layout: ${layout}
---
[title: T]
`),
      )
      expect(frame(slot(p, 'logo'))).toEqual(['80%', '5.19%', '15%', '11.76%'])
    }
    // A cover's headings are below the logo, so nothing is narrowed.
    expect(frame(slot(page(deck('+++\n---\nlayout: cover\n---\n[title: T]\n')), 'title'))).toEqual([
      '8%',
      '25%',
      '84%',
      '22%',
    ])
    const none = page('+++\n\n[title: T]\n')
    expect(slot(none, 'logo')).toBeUndefined()
    expect(frame(slot(none, 'title'))).toEqual(['5%', '9.17%', '90%', '7.78%'])
  })

  it('LANG-025: a heading that writes its own place keeps it; an alt not written is left out, not made up', () => {
    const p = page(
      '===\nlogo: figs/lab.svg\n===\n[title x=5% y=8% w=90% h=14%: Over it, as written]\n',
    )
    expect(frame(slot(p, 'title'))).toEqual(['5%', '8%', '90%', '14%'])
    const img = nodes(slot(p, 'logo') as Node)[0] as Node
    expect(attr(img, 'alt')).toBeUndefined()
  })
})
