import type { Node } from '../tree'

/** One phrasing block can be a page heading; several blocks retain their flow meaning. */
export function headingContent(blocks: readonly Node[]): boolean {
  return blocks.length === 1 && ['p', 'h', 'img'].includes(blocks[0]?.head ?? '')
}
