import type { Slide } from '../deck-types'
import type { PageSize } from '../page'

/** A memo as the agent tools give it (MCP-004): its place in `%` of the page, text and lines. */
export interface MemoSummary {
  x: number
  y: number
  w?: number
  h?: number
  collapsed: boolean
  text: string
  startLine: number
  endLine: number
}

const percent = (px: number, side: number) => Math.round((px / side) * 10000) / 100

/**
 * The memos of a page for an agent to read (LANG-048, MCP-004): what each says, where it is on
 * the page, and the one-based lines it is written on, from `lineAt` of an offset in the text.
 */
function memoSummaries(
  slide: Slide,
  page: PageSize,
  lineAt: (offset: number) => number,
): MemoSummary[] {
  return (slide.content.memos ?? []).map((memo) => {
    const from = slide.from + memo.from
    const to = slide.from + memo.to
    return {
      x: percent(memo.x, page.width),
      y: percent(memo.y, page.height),
      ...(memo.w === undefined ? {} : { w: percent(memo.w, page.width) }),
      ...(memo.h === undefined ? {} : { h: percent(memo.h, page.height) }),
      collapsed: memo.collapsed,
      text: memo.text,
      startLine: lineAt(from),
      endLine: lineAt(Math.max(from, to - 1)),
    }
  })
}

/** A page's memos as the agent tools give them, or nothing for a page without (MCP-004). */
export function memosField(
  slide: Slide,
  page: PageSize,
  lineAt: (offset: number) => number,
): { memos?: MemoSummary[] } {
  const memos = memoSummaries(slide, page, lineAt)
  return memos.length ? { memos } : {}
}

/** A page's notes as one text, blocks joined by an empty line, or none (MCP-004). */
export function notesText(slide: Slide): string | undefined {
  const { notes, text } = slide.content
  return notes.length
    ? notes.map((n) => text.slice(n.body.from, n.body.to)).join('\n\n')
    : undefined
}
