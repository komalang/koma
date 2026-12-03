import { multiColumn } from '../../core/lang/css/flow-columns'
import { type Roots, within } from './roots'

/**
 * Flow columns (LYT-019, LYT-021), read from the drawing: the CSS a theme, a document or a
 * `style` writes is known only once it applies, so each element or page flow whose computed
 * style sets more than one column is marked `data-flow-columns`, and slide.css lays it out from
 * the mark. What does not fit is marked once the page is laid out.
 */

/** What may hold flow columns: an element of a flow or a slot, and the page's own flow. */
const CONTAINERS =
  '.slide .koma:not([data-tag="col"], [data-tag="row"], [data-tag="figure"], [data-tag="table"], [data-tag="chart"], [data-tag="diagram"], [data-tag="math"], [data-tag="code"], .line, .curve), .slide .koma-page-flow'

/** What a container holds in its flow: its children, through the box holding placed ones. */
export function flowItems(container: Element): HTMLElement[] {
  return [...container.children].flatMap((child) => {
    if (!(child instanceof HTMLElement)) return []
    if (child.classList.contains('koma-content')) return flowItems(child)
    if (child.hasAttribute('data-free') || child.matches('[data-slot]')) return []
    return [child]
  })
}

/**
 * Whether the container's height is its parent's to give, not its content's (LYT-021): the
 * page's flow, a slot, a column of a split, or an element whose height is written.
 */
function definiteHeight(container: HTMLElement): boolean {
  if (container.classList.contains('koma-page-flow') || container.style.height) return true
  let parent = container.parentElement
  if (parent?.classList.contains('koma-content')) parent = parent.parentElement
  if (!parent) return false
  return (
    !!parent.style.height ||
    parent.hasAttribute('data-fixed-box-height') ||
    parent.matches('.koma-page-flow, .slot, .koma-split > .koma')
  )
}

/**
 * Marks each flow-column container under `root` (LYT-019). A container whose height comes from
 * its content balances its columns whatever `column-fill` says, and is marked so too (LYT-021).
 */
export function markFlowColumns(root: Roots) {
  const candidates = within(root, CONTAINERS)
  // Every style is read before any mark is set, so the page is laid out once (SRC-004).
  const styles = candidates.map((element) => {
    const style = getComputedStyle(element)
    return {
      columns: multiColumn(style.columnCount, style.columnWidth),
      fill: style.columnFill,
    }
  })
  candidates.forEach((element, index) => {
    const read = styles[index]
    const columns = read?.columns === true
    if (columns !== element.hasAttribute('data-flow-columns'))
      element.toggleAttribute('data-flow-columns', columns)
    const unused = columns && read?.fill === 'auto' && !definiteHeight(element)
    if (unused !== element.hasAttribute('data-column-fill-unused'))
      element.toggleAttribute('data-column-fill-unused', unused)
  })
}

/** How far past an edge, in page pixels, a fragment is drawn before it does not fit. */
const TOLERANCE = 1

/**
 * Marks what does not fit its flow columns (LYT-021): the container, `data-column-overflow`, and
 * the first item drawn past its last column or below its bottom, `data-column-overflow-item`.
 * The drawing clips them at the container's edge (slide.css).
 */
export function markColumnOverflow(root: Roots) {
  for (const container of within(root, '.slide [data-flow-columns]')) {
    for (const marked of container.querySelectorAll('[data-column-overflow-item]'))
      marked.removeAttribute('data-column-overflow-item')
    const first = firstOverflowing(container)
    container.toggleAttribute('data-column-overflow', first !== undefined)
    first?.setAttribute('data-column-overflow-item', '')
  }
}

/** The first item of `container` drawn, in part, outside its content box. */
export function firstOverflowing(container: HTMLElement): HTMLElement | undefined {
  const box = container.getBoundingClientRect()
  if (!container.offsetWidth || !box.width) return undefined
  const scale = box.width / container.offsetWidth
  const style = getComputedStyle(container)
  const edge = (name: 'Right' | 'Bottom') =>
    ((Number.parseFloat(style[`padding${name}`]) || 0) +
      (Number.parseFloat(style[`border${name}Width`]) || 0)) *
    scale
  const right = box.right - edge('Right') + TOLERANCE * scale
  const bottom = box.bottom - edge('Bottom') + TOLERANCE * scale
  return flowItems(container).find((item) =>
    [...item.getClientRects()].some(
      (rect) => (rect.width > 0 || rect.height > 0) && (rect.right > right || rect.bottom > bottom),
    ),
  )
}

/** The rectangles an element is drawn in: one per column it runs through (LYT-022). */
export function fragmentsOf(element: Element): DOMRect[] {
  const rects = [...element.getClientRects()].filter((rect) => rect.width > 0 || rect.height > 0)
  return rects.length ? rects : [element.getBoundingClientRect()]
}

/** Whether an element is drawn across more than one column (LYT-022, LYT-023). */
export function splitAcrossColumns(element: Element): boolean {
  if (!element.closest('[data-flow-columns]')) return false
  const rects = fragmentsOf(element)
  if (rects.length < 2) return false
  const first = rects[0]
  return !!first && rects.some((rect) => Math.abs(rect.left - first.left) > 1)
}

/** An element as a finding names it: its tag, slot or the page's flow, and its `#id`. */
function nameOf(element: HTMLElement): string {
  const kind = element.classList.contains('koma-page-flow')
    ? 'page'
    : (element.dataset.slot ?? element.dataset.tag ?? (element.matches('.koma') ? 'box' : 'text'))
  const id = element.dataset.komaId ?? (element.id || undefined)
  return id ? `${kind} #${id}` : kind
}

/** A flow-column finding of a page as drawn (LYT-021), with the element it is written at. */
export interface ColumnFinding {
  code: 'column-overflow' | 'column-fill-unused'
  /** The element written in the file: the item that does not fit, or the container. */
  element: HTMLElement
  container: HTMLElement
  detail: string
}

/**
 * What the flow columns of a laid-out page say (LYT-021): each container with an item that does
 * not fit, naming the item and the container, and each whose `column-fill` has no height to fill.
 */
export function columnFindings(root: ParentNode): ColumnFinding[] {
  const found: ColumnFinding[] = []
  for (const container of root.querySelectorAll<HTMLElement>('.slide [data-flow-columns]')) {
    if (container.hasAttribute('data-column-fill-unused'))
      found.push({
        code: 'column-fill-unused',
        element: container,
        container,
        detail: `${nameOf(container)} column-fill`,
      })
    if (!container.hasAttribute('data-column-overflow')) continue
    const item = container.querySelector<HTMLElement>('[data-column-overflow-item]') ?? container
    found.push({
      code: 'column-overflow',
      element: item,
      container,
      detail: `${nameOf(item)} in ${nameOf(container)}`,
    })
  }
  return found
}

/** What may hold flow columns, and the marks its copy was drawn with (LYT-019, LYT-021). */
const FLOW_COLUMN_HOLDERS = '.slide :is(.koma, .koma-page-flow)'
const FLOW_COLUMN_MARKS = ['data-flow-columns', 'data-column-fill-unused', 'data-column-overflow']

/** The file lays out flow columns as its copy was laid out: by the marks the copy was given. */
export function keepFlowColumns(host: ParentNode, content: ParentNode) {
  const drawn = [...host.querySelectorAll(FLOW_COLUMN_HOLDERS)]
  for (const [index, element] of [...content.querySelectorAll(FLOW_COLUMN_HOLDERS)].entries()) {
    const copy = drawn[index]
    if (!copy) continue
    for (const mark of FLOW_COLUMN_MARKS) element.toggleAttribute(mark, copy.hasAttribute(mark))
  }
}
