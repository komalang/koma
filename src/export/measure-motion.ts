import {
  readPageTransition,
  readStepEffect,
  type StepEffect,
} from '../core/lang/semantics/elements/motion'
import { motionDuration, type VisiblePageMotion } from '../render/motion/page-motion'

export interface EntranceTiming {
  step: number
  effect: StepEffect
  duration: number
}

export interface TurnTiming {
  effect: VisiblePageMotion
  duration: number
}

/** Everything that represents the same entering element takes that element's step and effect. */
export function entranceTimingOf(element: Element): EntranceTiming | undefined {
  const owner = element.closest<HTMLElement>('[data-step-effect][data-step]')
  if (owner?.closest<HTMLElement>('.slide')?.dataset.documentType !== 'slide') return undefined
  const effect = readStepEffect(owner.dataset.stepEffect)
  const step = Number(owner.dataset.step)
  if (!effect || !Number.isSafeInteger(step) || step < 1) return undefined
  const duration = motionDuration(
    getComputedStyle(owner).getPropertyValue('--koma-step-duration'),
    250,
  )
  return { step, effect, duration }
}

export function turnTimingOf(page: HTMLElement): TurnTiming | undefined {
  const effect = readPageTransition(page.dataset.komaTransition)
  if (effect !== 'push' && effect !== 'fade') return undefined
  const duration = motionDuration(
    getComputedStyle(page).getPropertyValue('--koma-transition-duration'),
    400,
  )
  return { effect, duration }
}
