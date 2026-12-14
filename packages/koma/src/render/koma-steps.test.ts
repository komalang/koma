import { describe, expect, it } from 'vitest'
import { readText } from '../core/lang/text'
import { attr, type Node, nodes, text, walk } from '../core/lang/tree'
import { buildDeck } from '../core/model/deck'
import { resolvePage } from '../core/model/koma-meaning'
import { slideSteps } from '../core/model/steps'
import { renderSlide } from './slide'

const source = `[title: Reveal]
[box #late x=5% y=75% w=90% step=5: Later box]
[col #early step=1:
  First region
]
[col #same step=1:
  [row #third step=3:
    Third region
  ]
]
`
const slideOf = (text: string) => {
  const slide = buildDeck(text, undefined).slides[0]
  if (!slide) throw new Error('No page')
  return slide
}

describe('canonical appearance groups', () => {
  it('FMT-016, LANG-004: groups include nested regions as well as page-level boxes', () => {
    const slide = slideOf(source)
    expect(slideSteps(slide)).toEqual([1, 3, 5])
    expect(slide.content.boxes.find((box) => box.id === 'late')?.step).toBe(5)
    const meaning = resolvePage(slide.content.root)
    expect([...meaning.steps.values()].sort((a, b) => a - b)).toEqual([1, 1, 3, 5])
    const html = renderSlide(slide)
    for (const [id, step] of [
      ['late', 5],
      ['early', 1],
      ['same', 1],
      ['third', 3],
    ])
      expect(html.match(new RegExp(`<[^>]+id="${id}"[^>]*>`))?.[0]).toContain(`data-step="${step}"`)
    expect(html).not.toContain('step-hidden')
  })

  it('FMT-016: invalid step values are diagnosed, preserved and do not hide content', () => {
    for (const value of ['0', '-1', '1.5', '"1.5"', 'later', '9007199254740992']) {
      const text = `[box #bad x=5% y=40% w=90% step=${value}: Still visible]\n`
      const read = readText(text)
      expect(read.findings, value).toContainEqual(
        expect.objectContaining({ code: 'bad-value', detail: 'step' }),
      )
      const slide = slideOf(text)
      expect(slideSteps(slide), value).toEqual([])
      expect(renderSlide(slide), value).not.toContain('data-step=')
      expect(renderSlide(slide), value).toContain('Still visible')
      expect(
        attr(
          nodes(slide.content.root).find((node) => attr(node, 'id')?.type === 'word') ??
            slide.content.root,
          'step',
        ),
        value,
      ).toBeDefined()
    }
  })
  it('FMT-016: nested elements wait for their parent without empty early actions', () => {
    const slide = slideOf(
      '[box #parent x=5% y=35% w=90% h=50% step=3:\n  [box #early step=1: Together]\n  [box #plain: Inherited]\n  [box #late step=5: Later]\n]\n',
    )
    const meaning = resolvePage(slide.content.root)
    const groups: Record<string, number> = {}
    for (const [node, group] of meaning.steps) groups[text(node, 'id') ?? '?'] = group
    expect(groups).toEqual({ parent: 3, early: 3, plain: 3, late: 5 })
    expect(slideSteps(slide)).toEqual([3, 5])
    let early: Node | undefined
    walk(slide.content.root, (node) => {
      if (text(node, 'id') === 'early') early = node
    })
    expect(early && attr(early, 'step')).toEqual({ type: 'number', n: 1 })
  })
})

it('LANG-045: a reused page redraws its entrance values when the document default changes', () => {
  const source = '===\nstep-effect: fade\n===\n\n[box #enter step=1: Text]\n'
  const before = buildDeck(source)
  const after = buildDeck(source.replace('step-effect: fade', 'step-effect: rise'), before)
  const oldPage = before.slides[0]
  const newPage = after.slides[0]
  if (!oldPage || !newPage) throw Error('Missing page')
  expect(newPage.content).toBe(oldPage.content)
  expect(renderSlide(oldPage)).toContain('data-step-effect="fade"')
  expect(renderSlide(newPage)).toContain('data-step-effect="rise"')
})
