import { splitAcrossColumns } from '../render/fit'
import { PptxLimitError } from './pptx/pptx-limit'

/** One export-only DOM partition. Computed style and measured geometry stay on the live node. */
export interface ColumnPart {
  element: HTMLElement
  decoration: boolean
  /** Laid out in flow columns: written where it is drawn, and no longer flows on (LYT-023). */
  flowColumn?: true
}

/**
 * What a column cannot yet carry into PowerPoint: a shape. Pictures, figures, diagrams, math,
 * tables and code are measured in the column's own frame, as they are in a slot.
 */
const HELD: [string, string][] = [['[data-tag="shape"], [data-tag="line"]', 'a shape']]

/** Basic editable columns only; do not replace a missing capability with flattened text. */
export function columnParts(root: HTMLElement, page: number): ColumnPart[] | undefined {
  if (
    !root.matches('[data-tag="col"], [data-tag="row"], [data-flow-columns]') &&
    !root.querySelector(
      '.koma-split, .koma[data-tag="col"], .koma[data-tag="row"], [data-flow-columns]',
    ) &&
    // A box drawn on its own ground inside a slot, as a note under a list, is a shape of its own
    // with its text over it, as it is in a column (EXP-002).
    ![...root.querySelectorAll('.koma')].some(drawsGround)
  )
    return undefined
  const refuse = (what: string): never => {
    throw new PptxLimitError(page, what)
  }
  const held = root.querySelector(HELD.map(([selector]) => selector).join(', '))
  if (held) refuse(`${HELD.find(([selector]) => held.matches(selector))?.[1]} inside a column`)
  const ancestors: HTMLElement[] = []
  for (let parent = root.parentElement; parent; parent = parent.parentElement) {
    ancestors.push(parent)
    if (parent.classList.contains('slide')) break
  }
  for (const element of [...ancestors, root, ...root.querySelectorAll<HTMLElement>('*')]) {
    // The marks inside a drawing (a formula's, a diagram's, a PDF figure's) are carried as the
    // drawing they make up, measured whole; their own transforms are part of that picture.
    if ((element as Element as SVGElement).ownerSVGElement) continue
    const style = getComputedStyle(element)
    const transformed = ['transform', 'translate', 'rotate', 'scale'].some((key) => {
      const value = style.getPropertyValue(key).trim()
      return value !== '' && value !== 'none'
    })
    const zoom = style.getPropertyValue('zoom')
    if (transformed || (zoom && zoom !== '1' && zoom !== 'normal')) refuse('transformed columns')
    if (
      element !== root &&
      root.contains(element) &&
      ['absolute', 'fixed', 'sticky'].includes(style.position) &&
      // A fitted figure lays its picture over its media area; the picture is measured where it
      // is painted, as anywhere on the page.
      !element.matches(
        '.koma-figure-media > img, .koma-crop-room, .koma-crop > img, .koma-crop > .pdf-figure > svg',
      )
    )
      refuse('a freely placed element inside a column')
    if (style.visibility === 'hidden' || style.visibility === 'collapse')
      refuse('hidden content inside a column')
    if (
      (style.order && style.order !== '0') ||
      (style.zIndex && style.zIndex !== 'auto' && style.zIndex !== '0')
    )
      refuse('reordered content inside a column')
    const clip = style.getPropertyValue('clip-path')
    if (clip && clip !== 'none') refuse('clipped columns')
    if (
      // A drawing's own edge is part of the picture it is carried as, and a cropped picture's
      // frame is the part of it PowerPoint shows, cut the same way (LANG-004, 7m).
      !element.matches('svg, .koma-crop') &&
      (['hidden', 'clip', 'scroll', 'auto'].includes(style.overflowX) ||
        ['hidden', 'clip', 'scroll', 'auto'].includes(style.overflowY))
    ) {
      const rect = element.getBoundingClientRect()
      const children = element === root || root.contains(element) ? drawnChildren(element) : [root]
      for (const child of children) {
        // Inside a cropped picture's frame, what reaches past it is the cut part (7m).
        if (child.parentElement?.closest('.koma-crop')) continue
        const inside = child.getBoundingClientRect()
        if (
          inside.left < rect.left - 1 ||
          inside.top < rect.top - 1 ||
          inside.right > rect.right + 1 ||
          inside.bottom > rect.bottom + 1
        )
          refuse('content clipped inside a column')
      }
    }
  }
  const parts: ColumnPart[] = []
  const visit = (element: HTMLElement) => {
    const style = getComputedStyle(element)
    if (
      style.display === 'none' ||
      style.visibility === 'hidden' ||
      style.visibility === 'collapse' ||
      element.matches('.value[data-value]')
    )
      return
    if (!element.querySelector('.koma')) {
      parts.push({ element, decoration: false })
      return
    }
    // The container paints behind its own text and children. Content stays in DOM order,
    // including paragraphs before and after the split; nothing is read twice by a parent.
    parts.push({ element, decoration: true })
    for (const child of element.childNodes) {
      if (child instanceof HTMLElement) visit(child)
      else if (child.nodeType === Node.TEXT_NODE && child.textContent?.trim())
        refuse('text written beside the columns in their holder')
    }
  }
  visit(root)
  // Flow columns are written item by item where each is drawn; an item that runs on into the
  // next column has no one place to be written (LYT-023).
  for (const part of parts) {
    if (!part.element.matches('[data-flow-columns] *')) continue
    part.flowColumn = true
    if (splitAcrossColumns(part.element))
      refuse(`${itemName(part.element)} split across text columns; write break-inside: avoid on it`)
  }
  return parts
}

/** An item of flow columns as the refusal names it: its tag and `#id`, or its text's kind. */
function itemName(element: HTMLElement): string {
  const tag = element.dataset.tag ?? element.localName
  const id = element.dataset.komaId
  return `[${tag}${id ? ` #${id}` : ''}]`
}

/** Whether `element` paints a fill, a border or a shadow of its own. */
function drawsGround(element: Element): boolean {
  const style = getComputedStyle(element)
  const clear = /^(?:transparent|rgba\([^)]*,\s*0(?:\.0*)?\s*\))$/u
  const ground = style.backgroundColor.trim()
  return (
    (ground !== '' && !clear.test(ground)) ||
    (style.boxShadow !== '' && style.boxShadow !== 'none') ||
    (['Top', 'Right', 'Bottom', 'Left'] as const).some(
      (side) =>
        style[`border${side}Style`] !== 'none' &&
        Number.parseFloat(style[`border${side}Width`]) > 0,
    )
  )
}

/**
 * What `element` draws as its children: a child laid out as its own children (`display:
 * contents`, as a PDF picture's wrapper in a figure is) has no box, so they stand for it.
 */
function drawnChildren(element: Element): Element[] {
  return [...element.children].flatMap((child) =>
    getComputedStyle(child).display === 'contents' ? drawnChildren(child) : [child],
  )
}
