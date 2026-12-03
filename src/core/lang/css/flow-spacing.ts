/**
 * The flow-column and flow-spacing parts of a theme's or a document's CSS (LYT-019, THM-032),
 * as the Koma style compiler (`koma-style.ts`) writes them: which declarations make columns, and
 * the rules that give an element's gap and block margins to its flow.
 */
import * as csstree from 'css-tree'
import { calcGap } from '../semantics/split'
import { COLUMN_CONTAINER_PROPERTIES } from './flow-columns'

/** The declarations that make a container's flow run in columns (LYT-019). */
const COLUMN_DECLARATIONS: ReadonlySet<string> = new Set(COLUMN_CONTAINER_PROPERTIES)
export const columnDeclaration = (child: csstree.CssNode) =>
  child.type === 'Declaration' && COLUMN_DECLARATIONS.has(child.property.toLowerCase())

/** The parts of a value written apart by spaces, each as CSS. */
function valueParts(value: csstree.CssNode): string[] {
  if (value.type !== 'Value') return [csstree.generate(value).trim()]
  const parts: string[] = []
  value.children.forEach((child) => {
    if (child.type !== 'WhiteSpace') parts.push(csstree.generate(child))
  })
  return parts
}

/**
 * The space a declaration writes before and after an element in its flow, and what it writes at
 * its sides, from `margin`, `margin-block` and their sides (THM-032). Nothing when a variable may
 * stand for more than one of its values.
 */
function blockMargins(
  property: string,
  value: csstree.CssNode,
): { before?: string; after?: string; left?: string; right?: string } | undefined {
  const whole = csstree.generate(value).trim()
  switch (property) {
    case 'margin-top':
    case 'margin-block-start':
      return { before: whole }
    case 'margin-bottom':
    case 'margin-block-end':
      return { after: whole }
  }
  const parts = valueParts(value)
  // A variable may stand for more than one of the values, so which side it sets is not known.
  if (parts.some((part) => /^var\(/iu.test(part))) return undefined
  if (property === 'margin-block') {
    const [before, after = before] = parts
    return before === undefined ? undefined : { before, ...(after ? { after } : {}) }
  }
  if (property !== 'margin') return undefined
  const [top, right = top, bottom = top, left = right] = parts
  if (top === undefined || right === undefined || bottom === undefined || left === undefined)
    return undefined
  return { before: top, after: bottom, left, right }
}

const declaration = (text: string) =>
  csstree.parse(text, { context: 'declaration', parseCustomProperty: true }) as csstree.Declaration

/**
 * The space a theme's or a document's rule writes between what an element's flow holds, and
 * before and after the element in its own (THM-032): its `gap` or `row-gap` reaches its flow as
 * `style` does (LANG-033), and its block margins add to the gap before and after it. A rule of a
 * theme keeps its margins as written, beside the values the flow reads; a document's rule, which
 * no layer holds, gives them to the flow alone, so they add to the gap there too.
 */
export function flowSpacing(
  rule: csstree.Rule,
  elements: readonly string[],
  kind: 'slide' | 'theme',
): csstree.Rule[] {
  const between: string[] = []
  const after: string[] = []
  rule.block.children.forEach((child, item, list) => {
    if (child.type !== 'Declaration') return
    const property = child.property.toLowerCase()
    const important = child.important ? ' !important' : ''
    if (property === 'gap' || property === 'row-gap') {
      const parts = valueParts(child.value)
      const written =
        property === 'gap' && parts.length > 1 ? parts[0] : csstree.generate(child.value)
      const gap = written === undefined ? undefined : calcGap(written)
      if (gap) between.push(`--koma-flow-between:${gap}${important}`)
      return
    }
    if (!property.startsWith('margin')) return
    const margins = blockMargins(property, child.value)
    if (!margins) return
    const mirrors: string[] = []
    if (margins.before !== undefined)
      mirrors.push(`--koma-margin-before:${margins.before}${important}`)
    if (margins.after !== undefined) {
      mirrors.push(`--koma-margin-after:${margins.after}${important}`)
      after.push(`--koma-margin-prev:${margins.after}${important}`)
    }
    if (kind === 'slide') {
      if (margins.left !== undefined) mirrors.push(`margin-left:${margins.left}${important}`)
      if (margins.right !== undefined) mirrors.push(`margin-right:${margins.right}${important}`)
    }
    const created = new csstree.List<csstree.CssNode>().fromArray(mirrors.map(declaration))
    if (kind === 'slide') list.replace(item, created)
    else if (item.next) list.insertList(created, item.next)
    else list.appendList(created)
  })
  const made = (selectors: string[], declarations: string[]): csstree.Rule => ({
    type: 'Rule',
    prelude: csstree.parse(selectors.join(','), {
      context: 'selectorList',
    }) as csstree.SelectorList,
    block: {
      type: 'Block',
      children: new csstree.List<csstree.CssNode>().fromArray(declarations.map(declaration)),
    },
  })
  const rules: csstree.Rule[] = []
  if (between.length)
    rules.push(
      made(
        elements.flatMap((element) => [
          `${element}:not([data-flow-gap])>*`,
          `${element}:not([data-flow-gap])>.koma-content>*`,
        ]),
        between,
      ),
    )
  if (after.length)
    rules.push(
      made(
        elements.flatMap((element) => [`${element}+*`, `${element}+[data-free]+*`]),
        after,
      ),
    )
  return rules
}
