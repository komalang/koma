import { listProblem } from '../../parser/value-kinds'
import { attr, type Node, nodes, text, type Value } from '../../tree'

/** An appearance group is a positive, exactly represented integer (FMT-016). */
export const stepValue = (value: Value | undefined): number | undefined =>
  value?.type === 'number' && Number.isSafeInteger(value.n) && value.n >= 1 ? value.n : undefined

export const stepOf = (node: Node): number | undefined => stepValue(attr(node, 'step'))

/**
 * How a box shows its items one at a time (LANG-045): all of them from its step, all but the
 * first, or each at the step written for it, 0 being shown from the start.
 */
export type StepItems = { kind: 'all' | 'rest' } | { kind: 'list'; steps: readonly number[] }

export function stepItemsValue(value: Value | undefined): StepItems | undefined {
  if (value?.type === 'word' || value?.type === 'string') {
    const word = value.value.trim()
    return word === 'all' || word === 'rest' ? { kind: word } : undefined
  }
  if (value?.type !== 'list' || value.problem || listProblem('step-items', value.items))
    return undefined
  return { kind: 'list', steps: value.items.map((item) => Number(item.value)) }
}

export const stepItemsOf = (node: Node): StepItems | undefined =>
  stepItemsValue(attr(node, 'step-items'))

/**
 * The items a box shows one at a time (LANG-045): each item of a list written at its top level,
 * and each other block or element at its top level. A heading, drawn at levels 2 to 6 inside an
 * element (LANG-017), comes with the item after it; one with nothing after it is an item of its
 * own.
 */
function stepItemUnits(owner: Node): Node[][] {
  const units: Node[][] = []
  let headings: Node[] = []
  const add = (unit: Node) => {
    units.push([...headings, unit])
    headings = []
  }
  for (const child of nodes(owner)) {
    if (text(child, 'role') === 'notes') continue
    if (child.head === 'h') headings.push(child)
    else if (child.head === 'ul' || child.head === 'ol') for (const item of nodes(child)) add(item)
    else add(child)
  }
  if (headings.length) units.push(headings)
  return units
}

/**
 * The step each item of `owner` takes (LANG-045), 0 for shown with the box. `all` and `rest`
 * count from the box's own `step`, or from 1.
 */
export function stepItemSteps(owner: Node, items: StepItems): Map<Node, number> {
  const base = stepOf(owner) ?? 1
  const steps = new Map<Node, number>()
  const stepAt = (k: number): number => {
    if (items.kind === 'list') return items.steps[k] ?? 0
    if (items.kind === 'all') return base + k
    return k === 0 ? 0 : base + k - 1
  }
  stepItemUnits(owner).forEach((unit, k) => {
    for (const node of unit) steps.set(node, stepAt(k))
  })
  return steps
}
