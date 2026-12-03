import type { Finding } from '../../core'
import { isElement, type Node, nodes, text } from '../../tree'
import { stepOf } from './step'

export const PAGE_TRANSITIONS = ['none', 'fade', 'push'] as const
export type PageTransition = (typeof PAGE_TRANSITIONS)[number]

export const STEP_EFFECTS = ['appear', 'fade', 'rise'] as const
export type StepEffect = (typeof STEP_EFFECTS)[number]

export const MOTION_SETTINGS = ['transition', 'step-effect'] as const
export type MotionSetting = (typeof MOTION_SETTINGS)[number]

export const readPageTransition = (value: unknown) =>
  PAGE_TRANSITIONS.find((transition) => transition === value)

export const readStepEffect = (value: unknown) => STEP_EFFECTS.find((effect) => effect === value)

export function isMotionSetting(key: string): key is MotionSetting {
  return key === 'transition' || key === 'step-effect'
}

export function readMotionSetting(key: MotionSetting, value: unknown) {
  return key === 'transition' ? readPageTransition(value) : readStepEffect(value)
}

/** Effective steps and the effect of each outermost element that appears on a step (LANG-045). */
export interface StepMotion {
  steps: ReadonlyMap<Node, number>
  entrances: ReadonlyMap<Node, StepEffect>
  findings: Finding[]
}

export function resolveStepMotion(page: Node, initial: StepEffect = 'appear'): StepMotion {
  const steps = new Map<Node, number>()
  const entrances = new Map<Node, StepEffect>()
  const findings: Finding[] = []
  const visit = (node: Node, parent: number, inherited: StepEffect): boolean => {
    const role = text(node, 'role')
    if (role === 'notes' || (!node.src && role === 'unplaced')) return false

    const authored = isElement(node)
    const effectiveStep = authored ? Math.max(parent, stepOf(node) ?? 0) : parent
    const explicitEffect = authored ? readStepEffect(text(node, 'step-effect')) : undefined
    const effect = explicitEffect ?? inherited
    if (authored && effectiveStep > 0) {
      steps.set(node, effectiveStep)
      if (effectiveStep > parent) entrances.set(node, effect)
    }

    let hasStep = effectiveStep > 0
    for (const child of nodes(node)) if (visit(child, effectiveStep, effect)) hasStep = true
    if (authored && explicitEffect && ((parent > 0 && effectiveStep === parent) || !hasStep)) {
      findings.push({
        level: 'note',
        code: 'step-effect-unused',
        detail: hasStep ? 'shared-step' : 'no-step',
        ...(node.line === undefined ? {} : { line: node.line }),
        range: { ...node.src.head },
      })
    }
    return hasStep
  }
  visit(page, 0, initial)
  return { steps, entrances, findings }
}

/** The effect an element would take if it left its own value out (LANG-045). */
export function inheritedStepEffect(page: Node, target: Node, fallback: StepEffect): StepEffect {
  const visit = (node: Node, inherited: StepEffect): StepEffect | undefined => {
    if (node === target) return inherited
    const own = isElement(node) ? readStepEffect(text(node, 'step-effect')) : undefined
    for (const child of nodes(node)) {
      const found = visit(child, own ?? inherited)
      if (found !== undefined) return found
    }
    return undefined
  }
  return visit(page, fallback) ?? fallback
}

/**
 * Whether the target's own `step-effect` would go unused once its own `step` is removed: an
 * ancestor already brings it in, or nothing inside it appears on a step (LANG-045).
 */
export function stepEffectUnusedWithoutStep(page: Node, target: Node): boolean {
  const visit = (node: Node, parent: number): boolean | undefined => {
    if (node === target) {
      if (parent > 0) return true
      const later = (inner: Node): boolean =>
        nodes(inner).some((child) => (isElement(child) && (stepOf(child) ?? 0) > 0) || later(child))
      return !later(node)
    }
    const own = isElement(node) ? (stepOf(node) ?? 0) : 0
    for (const child of nodes(node)) {
      const found = visit(child, Math.max(parent, own))
      if (found !== undefined) return found
    }
    return undefined
  }
  return visit(page, 0) ?? true
}
