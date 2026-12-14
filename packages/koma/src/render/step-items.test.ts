import { describe, expect, it } from 'vitest'
import { applyChanges, formatKoma } from '../core/lang/format'
import { readText } from '../core/lang/text'
import { buildDeck } from '../core/model/deck'
import { slideSteps } from '../core/model/steps'
import { renderSlide } from './slide'

// Fictional pages: a tide table read point by point.
const slideOf = (src: string) => {
  const slide = buildDeck(src, undefined).slides[0]
  if (!slide) throw new Error('No page')
  return slide
}
/** Each drawn block or item with its text and its step marks, in order. */
const marked = (src: string) =>
  [...renderSlide(slideOf(src)).matchAll(/<(li|p|h\d)\b([^>]*)>(.*?)<\/\1>/gu)]
    .map(([, , attributes = '', inner = '']) => {
      const step = /data-step="(\d+)"/u.exec(attributes)?.[1]
      const effect = /data-step-effect="(\w+)"/u.exec(attributes)?.[1]
      return [inner.replace(/<[^>]+>/gu, '').trim(), step ?? '-', effect ?? '-']
    })
    .filter(([words]) => words !== 'Tides')
const codes = (src: string) => readText(src).findings.map((f) => [f.code, f.detail, f.line])

const list = (attributes: string) => `[title: Tides]
[main ${attributes}:
  - High water at dawn
  - Low water at noon
  - High water at dusk
]
`

describe('LANG-045: step-items shows what an element holds one item at a time', () => {
  it('all: each item from 1, with the element shown from the start', () => {
    const src = list('step-items=all step-effect=fade')
    expect(marked(src)).toEqual([
      ['High water at dawn', '1', 'fade'],
      ['Low water at noon', '2', 'fade'],
      ['High water at dusk', '3', 'fade'],
    ])
    expect(slideSteps(slideOf(src))).toEqual([1, 2, 3])
    expect(renderSlide(slideOf(src))).not.toMatch(/data-tag="main"[^>]*data-step=/u)
    expect(codes(src)).toEqual([])
  })

  it('all and rest start at the element’s step, which moves to its items', () => {
    expect(marked(list('step=2 step-items=all'))).toEqual([
      ['High water at dawn', '2', 'appear'],
      ['Low water at noon', '3', 'appear'],
      ['High water at dusk', '4', 'appear'],
    ])
    expect(marked(list('step-items=rest'))).toEqual([
      ['High water at dawn', '-', '-'],
      ['Low water at noon', '1', 'appear'],
      ['High water at dusk', '2', 'appear'],
    ])
    expect(marked(list('step=3 step-items=rest'))).toEqual([
      ['High water at dawn', '-', '-'],
      ['Low water at noon', '3', 'appear'],
      ['High water at dusk', '4', 'appear'],
    ])
  })

  it('a list gives each item its step, 0 shown with the element', () => {
    const src = `[title: Tides]
[figure #chart x=5% y=25% w=44% step=1: Tide chart]
[main x=52% y=25% w=43% step-items=(0, 1, 2):
  - Read from the chart at once
  - Read with the chart
  - The conclusion, last
]
`
    expect(marked(src).slice(-3)).toEqual([
      ['Read from the chart at once', '-', '-'],
      ['Read with the chart', '1', 'appear'],
      ['The conclusion, last', '2', 'appear'],
    ])
    expect(slideSteps(slideOf(src))).toEqual([1, 2])
  })

  it('with a list the element keeps its own step, and no item comes before it', () => {
    expect(marked(list('step=2 step-items=(0, 1, 3)'))).toEqual([
      ['High water at dawn', '2', '-'],
      ['Low water at noon', '2', '-'],
      ['High water at dusk', '3', 'appear'],
    ])
    expect(renderSlide(slideOf(list('step=2 step-items=(0, 1, 3)')))).toMatch(
      /data-tag="main"[^>]*data-step="2"/u,
    )
  })

  it('an item past the end of the list is shown with the element', () => {
    expect(marked(list('step-items=(2)'))).toEqual([
      ['High water at dawn', '2', 'appear'],
      ['Low water at noon', '-', '-'],
      ['High water at dusk', '-', '-'],
    ])
  })

  it('a heading comes with the item after it; blocks and elements are items', () => {
    const src = `[title: Tides]
[box x=5% y=20% w=90% step-items=all:
  # Morning

  - High water at dawn
  - Low water at noon

  # Evening

  A calm paragraph about dusk.

  [box: Slack water]

  # Notes
]
`
    expect(marked(src)).toEqual([
      ['Morning', '1', 'appear'],
      ['High water at dawn', '1', 'appear'],
      ['Low water at noon', '2', 'appear'],
      ['Evening', '3', 'appear'],
      ['A calm paragraph about dusk.', '3', 'appear'],
      ['Slack water', '-', '-'],
      ['Notes', '5', 'appear'],
    ])
    expect(renderSlide(slideOf(src))).toMatch(/<div[^>]*data-step="4"[^>]*>[\s\S]*Slack water/u)
    expect(slideSteps(slideOf(src))).toEqual([1, 2, 3, 4, 5])
  })

  it('an item that is nested keeps the steps of a list inside it with its item', () => {
    const src = `[title: Tides]
[main step-items=all:
  - High water
    - At dawn
    - At dusk
  - Low water
]
`
    const html = renderSlide(slideOf(src)).replace(/ data-(from|to)="\d+"/gu, '')
    expect(html).toContain(
      '<li data-step="1" data-step-effect="appear"><p>High water</p><ul><li><p>At dawn</p></li><li><p>At dusk</p></li></ul></li><li data-step="2" data-step-effect="appear"><p>Low water</p></li>',
    )
  })

  it('an invalid value is a bad value, ignored, and hides nothing', () => {
    for (const value of ['some', '"some"', '(1, -1)', '(1.5)', '(dawn)', '(1, 2', '()', '0', '2'])
      expect(codes(list(`step-items=${value}`)), value).toContainEqual([
        'bad-value',
        'step-items',
        2,
      ])
    expect(marked(list('step-items=some')).every(([, step]) => step === '-')).toBe(true)
    expect(codes(list('step-items="rest"'))).toEqual([])
  })

  it('is said once on a group, which takes only step and step-effect', () => {
    expect(codes('[title: Tides]\n[group step-items=all:\n  [box: A]\n]\n')).toContainEqual([
      'group-attribute',
      'step-items',
      2,
    ])
  })

  it('formats after step and step-effect', () => {
    const source = list('step-items=all step-effect=fade step=2')
    expect(applyChanges(source, formatKoma(source).changes)).toContain(
      '[main step=2 step-effect=fade step-items=all:',
    )
    const listed = list('step-items=(0,1,  2)')
    expect(applyChanges(listed, formatKoma(listed).changes)).toContain(
      '[main step-items=(0, 1, 2):',
    )
  })

  it('is kept on articles and posters, said as unused there', () => {
    const src = `===\ntype: article\n===\n[main step-items=all:\n  - One\n  - Two\n]\n`
    expect(codes(src)).toContainEqual(['type-unused-feature', 'step-items', 4])
  })
})
