import { attr, type Node, type Value } from '../../tree'

/** An appearance group is a positive, exactly represented integer (FMT-016). */
export const stepValue = (value: Value | undefined): number | undefined =>
  value?.type === 'number' && Number.isSafeInteger(value.n) && value.n >= 1 ? value.n : undefined

export const stepOf = (node: Node): number | undefined => stepValue(attr(node, 'step'))
