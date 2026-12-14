// @vitest-environment jsdom

import { describe, expect, it } from 'vitest'
import { buildDeck } from '../core/model/deck'
import { stepCount, stepPlan } from '../render/motion/step-plan'
import { renderSlide } from '../render/slide'
import { buildPageSvg, stagedPage } from './png'

// A fictional tide page: a box at step 1, two listed items one at a time from step 2, and a code
// block with three emphasis steps.
const SOURCE = `===
paginate: true
===
[title: Tides]
[box #first x=5% y=20% w=40% step=1: First build]
[main step=2 step-items=all:
  - High water at dawn
  - Low water at noon
]
\`\`\`ts {1|2|3}
const dawn = 1
const noon = 2
const dusk = 3
\`\`\`

+++

[title: Second]
[main: Plain]
`

const deck = buildDeck(SOURCE)
const slide = deck.slides[0]
if (!slide) throw new Error('No page')

/** The page as prepared for a still: drawn once, as `prepareHtmlSnapshot` leaves it. */
const prepared = () => {
  const template = document.createElement('template')
  template.innerHTML = renderSlide(slide)
  return template.content
}

/** What a stage shows: which steps are unseen, and which code lines are emphasised. */
const shown = (content: DocumentFragment) => ({
  hidden: [...content.querySelectorAll<HTMLElement>('[data-step]')]
    .filter((element) => element.classList.contains('step-hidden'))
    .map((element) => Number(element.dataset.step)),
  focus: [...content.querySelectorAll<HTMLElement>('.line-focus')].map((line) =>
    Number(line.dataset.line),
  ),
})

describe('EXP-011, FMT-016, CODE-004: a page drawn at each build stage', () => {
  it('counts the same builds as presenting does', () => {
    expect(stepCount(stepPlan(slide))).toBe(5)
  })

  it('hides each build past the stage and shows each one reached, code last', () => {
    const content = prepared()
    expect([0, 1, 2, 3, 4, 5].map((stage) => shown(stagedPage(content, stage)))).toEqual([
      { hidden: [1, 2, 3], focus: [1] },
      { hidden: [2, 3], focus: [1] },
      { hidden: [3], focus: [1] },
      { hidden: [], focus: [1] },
      { hidden: [], focus: [2] },
      { hidden: [], focus: [3] },
    ])
    // Every line not emphasised is dimmed.
    expect(stagedPage(content, 4).querySelectorAll('.line-dim')).toHaveLength(2)
  })

  it('leaves the prepared page as it is, so one drawing serves every stage', () => {
    const content = prepared()
    const before = new XMLSerializer().serializeToString(content)
    stagedPage(content, 0)
    stagedPage(content, 5)
    expect(new XMLSerializer().serializeToString(content)).toBe(before)
    // Without a stage, the page as drawn.
    expect(shown(stagedPage(content))).toEqual(shown(content))
  })

  it('keeps its own page number', () => {
    const number = stagedPage(prepared(), 0).querySelector('.page-counter [data-value="page"]')
    expect(number?.textContent).toBe('1')
  })

  it('hides builds not reached in the still, and stills the motion of those reached', () => {
    const svg = buildPageSvg({
      content: stagedPage(prepared(), 1),
      css: '',
      theme: undefined,
      width: 1280,
      height: 720,
    })
    expect(svg).toContain('.slide .step-hidden{visibility:hidden!important;}')
    expect(svg).toContain(
      '.slide [data-step]:not(.step-hidden){animation:none!important;transition:none!important;}',
    )
    expect(svg).toMatch(
      /data-step="2"[^>]*class="[^"]*step-hidden|class="[^"]*step-hidden[^"]*"[^>]*data-step="2"/,
    )
  })
})
