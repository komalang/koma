import { describe, expect, it } from 'vitest'
import { revealed, stepCount, stepsLeft } from './step-plan'

describe('presenting steps', () => {
  // Boxes at steps 1 and 3, and a code block with three emphasis steps: two more after its first.
  const plan = { boxes: [1, 3], code: [3] }

  it('PRS-002: counts the builds left on the page shown, down to none at the last', () => {
    expect(stepCount(plan)).toBe(4)
    expect([0, 1, 2, 3, 4].map((step) => stepsLeft(plan, step))).toEqual([4, 3, 2, 1, 0])
    expect(stepsLeft({ boxes: [], code: [] }, 0)).toBe(0)
    expect(stepsLeft(plan, 9)).toBe(0)
  })

  it('PRS-002: a page as the audience first sees it shows no step yet and each code block at its first', () => {
    expect(revealed(plan, 0)).toEqual({ upTo: 0, code: [0] })
    expect(revealed(plan, 4)).toEqual({ upTo: 3, code: [2] })
  })
})
