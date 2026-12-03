import type { Block, Range, SlideContent } from './deck'

/**
 * The span an editor opens on for a click at `at`, a position in the slide:
 * a box's body (BOX-001), or, in the page's flow, the run of its elements
 * around the click, up to a box written between them, so the text written
 * together is edited together (LYT-005). Positions are the slide's own; add
 * the slide's start for the deck's.
 */
export function editSpan(content: SlideContent, at: number): Range | undefined {
  const box = content.boxes.find((b) => at >= b.from && at < b.to)
  if (box) return { from: box.body.from, to: box.body.to }
  const blocks = content.flow
  const index = blocks.findIndex((block) => at >= block.from && at < block.to)
  if (index < 0) return undefined
  // Between two elements of the same run there is nothing but blank lines.
  const apart = (before: Block, after: Block) =>
    content.boxes.some((part) => part.from >= before.to && part.from < after.from)
  let first = index
  let last = index
  while (first > 0 && !apart(blocks[first - 1] as Block, blocks[first] as Block)) first--
  while (last < blocks.length - 1 && !apart(blocks[last] as Block, blocks[last + 1] as Block))
    last++
  return { from: (blocks[first] as Block).from, to: (blocks[last] as Block).to }
}
