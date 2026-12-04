import type { Finding } from '../../core'
import { type GroupMotion, isElement, type Node, nodes, text } from '../../tree'
import { stepItemSteps, stepItemsOf, stepOf } from './step'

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
  // A group's entrance effect, once per group: whether it shares the step above it and whether
  // anything in it has a step (LANG-027, LANG-045).
  const groupEffects = new Map<number, { motion: GroupMotion; shared: boolean; hasStep: boolean }>()
  // The steps a box's `step-items` gives what it holds, 0 for shown with the box (LANG-045).
  const itemSteps = new Map<Node, number>()
  const visit = (node: Node, parent: number, inherited: StepEffect): boolean => {
    const role = text(node, 'role')
    if (role === 'notes' || (!node.src && role === 'unplaced')) return false

    // The groups it is written in count as its nearest ancestors, outermost first (LANG-027).
    let above = parent
    let effectAbove = inherited
    const inGroups: { motion: GroupMotion; shared: boolean }[] = []
    for (const motion of node.groupMotions ?? []) {
      const outer = above
      above = Math.max(above, motion.step ?? 0)
      if (motion.effect) {
        effectAbove = motion.effect
        inGroups.push({ motion, shared: outer > 0 && above === outer })
      }
    }
    // An item of a box that shows its items one at a time comes at its own step (LANG-045).
    const item = itemSteps.get(node)
    if (item !== undefined) above = Math.max(above, item)
    // Text written in a group has no attributes, and takes the group's step (LANG-027).
    const steppable = isElement(node) || node.groupMotions !== undefined || item !== undefined
    const authored = isElement(node)
    const items = authored ? stepItemsOf(node) : undefined
    if (items) for (const [unit, step] of stepItemSteps(node, items)) itemSteps.set(unit, step)
    // With `all` or `rest`, its own step is where its items start, and the box shows with what
    // holds it (LANG-045).
    const own = items && items.kind !== 'list' ? 0 : (stepOf(node) ?? 0)
    const effectiveStep = steppable ? Math.max(above, own) : parent
    const explicitEffect = authored ? readStepEffect(text(node, 'step-effect')) : undefined
    const effect = explicitEffect ?? effectAbove
    if (steppable && effectiveStep > 0) {
      steps.set(node, effectiveStep)
      if (effectiveStep > parent) entrances.set(node, effect)
    }

    let hasStep = effectiveStep > 0
    for (const child of nodes(node)) if (visit(child, effectiveStep, effect)) hasStep = true
    for (const { motion, shared } of inGroups) {
      const seen = groupEffects.get(motion.at.from)
      if (seen) seen.hasStep ||= hasStep
      else groupEffects.set(motion.at.from, { motion, shared, hasStep })
    }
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
  for (const { motion, shared, hasStep } of groupEffects.values())
    if (shared || !hasStep)
      findings.push({
        level: 'note',
        code: 'step-effect-unused',
        detail: hasStep ? 'shared-step' : 'no-step',
        line: motion.line,
        range: { ...motion.at.head },
      })
  return { steps, entrances, findings }
}

/** The effect an element would take if it left its own value out (LANG-045). */
export function inheritedStepEffect(page: Node, target: Node, fallback: StepEffect): StepEffect {
  const visit = (node: Node, parent: StepEffect): StepEffect | undefined => {
    // The groups it is written in come between it and its parent, outermost first (LANG-027).
    let inherited = parent
    for (const motion of node.groupMotions ?? []) inherited = motion.effect ?? inherited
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
    const above = Math.max(parent, groupStepOf(node))
    if (node === target) {
      if (above > 0) return true
      const later = (inner: Node): boolean =>
        nodes(inner).some(
          (child) =>
            (isElement(child) && (stepOf(child) ?? 0) > 0) ||
            groupStepOf(child) > 0 ||
            later(child),
        )
      return !later(node)
    }
    const own = isElement(node) ? (stepOf(node) ?? 0) : 0
    for (const child of nodes(node)) {
      const found = visit(child, Math.max(above, own))
      if (found !== undefined) return found
    }
    return undefined
  }
  return visit(page, 0) ?? true
}

/** The largest step written on the groups a node is in, or 0 (LANG-027). */
export const groupStepOf = (node: Node): number =>
  Math.max(0, ...(node.groupMotions ?? []).map((motion) => motion.step ?? 0))
