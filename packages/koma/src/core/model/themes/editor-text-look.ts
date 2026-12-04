/**
 * The look a page gives its marked-up words, taken on by the in-place editor laid over it (BOX-011,
 * FP-024). The editor is the page's next sibling (`.slide ~ .slide-layer .box-editor`), outside
 * the slide, so a rule that colours text on the slide reaches it only through a mirror of that
 * rule. A mirror carries the words' own look alone, never boxes, backgrounds or spacing, so the
 * editor's caret, selection and frame stay as they are.
 */
import * as csstree from 'css-tree'

const TEXT_LOOK =
  /^(?:color|font-(?:weight|style|family|variant(?:-[a-z]+)?)|text-decoration(?:-[a-z]+)?|text-shadow|text-transform|letter-spacing|-webkit-text-(?:fill-color|stroke(?:-[a-z]+)?))$/

/** Where the editor over a slide matched by `slide` is: its sibling layer's editor. */
export const editorOver = (slide: string) => `${slide} ~ .slide-layer .box-editor`

/** How the editor writes each inline element of the slide: its marks are spans with these classes. */
const EDITOR_MARKS: Readonly<Record<string, string>> = {
  strong: '.cm-strong',
  b: '.cm-strong',
  em: '.cm-em',
  i: '.cm-em',
  s: '.cm-strike',
  del: '.cm-strike',
  a: '.cm-link',
  code: '.cm-code',
  mark: '.cm-highlight',
}

/** The declarations of `block` that are the words' own look, cloned. */
function textLook(block: csstree.Block): csstree.List<csstree.CssNode> {
  return block.children
    .filter((child) => child.type === 'Declaration' && TEXT_LOOK.test(child.property.toLowerCase()))
    .map((child) => csstree.clone(child))
}

/**
 * The editor's counterpart of a scoped slide selector `… .slide <one inline compound>`: an inline
 * element becomes the editor's mark for it, and a classed span (`.koma-span`, `[data-koma-classes]`,
 * `.koma-text-style-…`) stays as it is, as the editor draws those spans alike. Undefined for any
 * other selector, whose context the editor does not have.
 */
export function editorInlineSelector(selector: csstree.Selector): string | undefined {
  const nodes = selector.children.toArray()
  const at = nodes.findIndex(
    (node) => node.type === 'ClassSelector' && csstree.ident.decode(node.name) === 'slide',
  )
  const combinator = nodes[at + 1]
  if (at < 0 || combinator?.type !== 'Combinator' || combinator.name !== ' ') return undefined
  const compound = nodes.slice(at + 2)
  if (!compound.length || compound.some((node) => node.type === 'Combinator')) return undefined
  const slide = csstree.generate({
    type: 'Selector',
    children: new csstree.List<csstree.CssNode>().fromArray(nodes.slice(0, at + 1)),
  })
  const [first] = compound
  if (compound.length === 1 && first?.type === 'TypeSelector') {
    const mark = EDITOR_MARKS[first.name.toLowerCase()]
    return mark ? `${editorOver(slide)} ${mark}` : undefined
  }
  const classed = compound.some(
    (node) =>
      (node.type === 'ClassSelector' &&
        /^koma-(?:span$|text-style-)/.test(csstree.ident.decode(node.name))) ||
      (node.type === 'AttributeSelector' && csstree.generate(node.name) === 'data-koma-classes'),
  )
  const plain = compound.every(
    (node) =>
      node.type === 'ClassSelector' ||
      node.type === 'AttributeSelector' ||
      (node.type === 'TypeSelector' && node.name.toLowerCase() === 'span'),
  )
  if (!classed || !plain) return undefined
  return `${editorOver(slide)} ${compound.map((node) => csstree.generate(node)).join('')}`
}

/** A rule giving `selectors` the text look of `block`, or undefined when it has none. */
export function editorTextRule(
  selectors: readonly string[],
  block: csstree.Block,
): csstree.Rule | undefined {
  const look = textLook(block)
  if (!selectors.length || look.isEmpty) return undefined
  return {
    type: 'Rule',
    prelude: csstree.parse(selectors.join(','), {
      context: 'selectorList',
    }) as csstree.SelectorList,
    block: { type: 'Block', children: look },
  }
}
