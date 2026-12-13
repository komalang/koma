/**
 * What presenting a slide steps through (FMT-016, CODE-004): first the
 * boxes with a step, in step order; then, block by block as they are
 * written, each code block's emphasis steps after its first. Presenting and
 * the PDF's build stages (EXP-001) count them here.
 */
import type { Slide } from '../../core/model/deck'
import { slideSteps } from '../../core/model/steps'
import { codeOptions } from '../code/code-lines'
import { fenceOf, fencesIn } from '../code/fence'
import { type StepCounts, stepCount } from './step-reveal'

export { revealed, stepCount } from './step-reveal'

/** The boxes' steps, in order, and how many emphasis steps each code block with more than one has. */
export interface StepPlan extends StepCounts {
  boxes: number[]
  code: number[]
}

export function stepPlan(slide: Slide): StepPlan {
  const code: number[] = []
  for (const fence of fencesIn(slide.content.root)) {
    const steps = codeOptions(fenceOf(fence).meta).focus.length
    if (steps > 1) code.push(steps)
  }
  return { boxes: slideSteps(slide), code }
}

/** How many more times Next shows more of the slide at `step` before the page turns (PRS-002). */
export const stepsLeft = (plan: StepPlan, step: number) => Math.max(0, stepCount(plan) - step)
