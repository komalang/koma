/**
 * Drawing a slide again while text is written in one of its slots (ADR-0013): the
 * editor lives in the slot, so the slot and the elements above it stay where they
 * are, and only what is around them is replaced. Taken out of the page, the editor
 * would lose its focus and the composition of what is being typed.
 */

/** Marks the element an editor written in a slot is mounted on. */
export const IN_SLOT_EDITOR = 'data-in-slot-editor'

/** What the drawn blocks under an editor in their slot carry, out of sight (ADR-0013). */
export const WRITTEN_OVER = 'written-over'

/** Whether `element` is a drawn block of a slot's text, which an editor there writes in place of. */
function writtenBlock(element: Element): boolean {
  return element.hasAttribute('data-from') && !element.classList.contains('box')
}

/** Replaces only the edited source range, leaving the rest of the slot in context. */
export function dockSlotEditor(editor: HTMLElement, span?: { from: number; to: number }): void {
  const slot = editor.parentElement
  if (!slot) return
  if (span) {
    editor.dataset.editFrom = String(span.from)
    editor.dataset.editTo = String(span.to)
  }
  const origin = Number(slot.closest<HTMLElement>('.slide')?.dataset.slideFrom ?? 0)
  const from = Number(editor.dataset.editFrom) - origin
  const to = Number(editor.dataset.editTo) - origin
  const blocks = [...slot.children].filter((child) => child !== editor)
  for (const block of blocks) {
    const start = Number(block.getAttribute('data-from'))
    const end = Number(block.getAttribute('data-to'))
    const overlaps = from === to ? start <= from && end >= to : start < to && end > from
    block.classList.toggle(WRITTEN_OVER, writtenBlock(block) && overlaps)
  }
  // With nothing written over, as when the run was emptied, the editor goes where its start is:
  // before the first block drawn from after it.
  const first =
    blocks.find((block) => block.classList.contains(WRITTEN_OVER)) ??
    blocks.find((block) => Number(block.getAttribute('data-from')) >= from)
  // The blocks move around the live editor, never the editor itself: taken out of the page even
  // for a moment, it would lose its focus and the composition of what is being typed.
  if (first && editor.nextElementSibling !== first) {
    const at = blocks.indexOf(first)
    editor.before(...blocks.slice(0, at))
    editor.after(...blocks.slice(at))
  } else if (!first && Number.isFinite(from) && blocks.length > 0) {
    // Nothing is drawn from after it: every block goes before it.
    if (editor.previousElementSibling !== blocks.at(-1) || editor.nextElementSibling)
      editor.before(...blocks)
  }
}

/**
 * Whether `fresh`, newly drawn, stands for `live`: the same element, slot and layout, and where
 * it starts. What holds the editor starts before what is written in it, so its start stays; it
 * tells a koma written in from its siblings (BOX-001).
 */
function sameKind(fresh: Element, live: Element, byStart: boolean) {
  return (
    fresh.tagName === live.tagName &&
    fresh.getAttribute('data-slot') === live.getAttribute('data-slot') &&
    fresh.getAttribute('data-layout') === live.getAttribute('data-layout') &&
    (!byStart || fresh.getAttribute('data-from') === live.getAttribute('data-from'))
  )
}

/**
 * The elements of the new drawing under `fresh` that stand for `path`, one for each, or none. A
 * wrapper with no start of its own, as a split's, may have siblings of its kind: the one whose
 * own elements go on to the rest of the path is taken (BOX-001).
 */
function matchPath(
  fresh: Element,
  path: readonly Element[],
  byStart = true,
): Element[] | undefined {
  const [live, ...rest] = path
  if (!live) return []
  for (const child of fresh.children) {
    if (!sameKind(child, live, byStart)) continue
    const below = matchPath(child, rest, byStart)
    if (below) return [child, ...below]
  }
  return undefined
}

/** Gives `live` the attributes of `fresh`, keeping the editor's own mark. */
function takeAttributes(live: Element, fresh: Element) {
  for (const { name } of [...live.attributes])
    if (!fresh.hasAttribute(name) && name !== IN_SLOT_EDITOR) live.removeAttribute(name)
  for (const { name, value } of [...fresh.attributes])
    if (live.getAttribute(name) !== value) live.setAttribute(name, value)
}

/**
 * Puts `html` in `section`. With an editor in one of its slots, that slot and the
 * elements it is in are kept and given their new attributes; everything else is
 * the new drawing, and the slot's own drawn blocks go under the editor, out of
 * sight. When the new drawing has no such slot, as after its layout changed, the
 * editor is told with a `slot-gone` event and the whole slide is drawn again.
 */
export function redraw(section: HTMLElement, html: string): void {
  const editor = section.querySelector<HTMLElement>(`[${IN_SLOT_EDITOR}]`)
  const slot = editor?.parentElement
  if (!editor || !slot) {
    section.innerHTML = html
    return
  }
  const next = section.ownerDocument.createElement('section')
  next.innerHTML = html
  const path: Element[] = []
  for (let node: Element | null = slot; node && node !== section; node = node.parentElement)
    path.unshift(node)
  // Each kept element is matched in the new drawing before anything is moved.
  // An edit before the slot, as from the format pane or an undo, moves every start after it: then
  // the elements are matched by kind, slot and layout alone, as before starts were compared.
  const matches = matchPath(next, path) ?? matchPath(next, path, false)
  if (!matches) {
    editor.dispatchEvent(new Event('slot-gone'))
    section.innerHTML = html
    return
  }
  let parent: Element = next
  path.forEach((live, level) => {
    const match = matches[level] as Element
    const siblings = [...parent.children]
    const at = siblings.indexOf(match)
    // The kept element is never taken out of the page; what is around it is.
    for (const child of [...(live.parentElement as Element).children])
      if (child !== live) child.remove()
    live.before(...siblings.slice(0, at))
    live.after(...siblings.slice(at + 1))
    takeAttributes(live, match)
    parent = match
  })
  for (const child of [...slot.children]) if (child !== editor) child.remove()
  const drawn = [...(matches.at(-1) as Element).children]
  editor.after(...drawn)
  dockSlotEditor(editor)
}
