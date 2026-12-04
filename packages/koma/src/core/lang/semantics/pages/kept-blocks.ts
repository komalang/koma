/**
 * The blocks a page keeps whole as their source: presenter notes (LANG-004, LANG-029) and memos
 * (LANG-048). Neither is read as the page's structure, and neither is drawn on the page.
 */

import type { ProjectedMemo, ProjectedNotes } from '../../ast/scan'
import type { Finding } from '../../core'
import { memoAttributes } from '../../parser/memo-attributes'
import { memoText } from '../../parser/memo-lines'
import { noteAttributes } from '../../parser/note-attributes'
import { type MemoLength, type Node, node, type PageMemo, word } from '../../tree'

/** Presenter notes as a container only presenter paths read, saying what is wrong with them. */
export function notesNode(notes: ProjectedNotes, findings: Finding[]): Node {
  const { line } = notes.open
  const at = line.index + 1
  for (const { code, from, to } of noteAttributes(line.text, line.from).findings)
    findings.push({ level: 'warning', code, line: at, range: { from, to } })
  if (!notes.closed) findings.push({ level: 'error', code: 'unclosed-notes', line: at })
  const n = node('container', [['role', word('notes')]])
  n.line = at
  n.src = {
    kind: 'notes',
    form: 'open',
    from: notes.from,
    to: notes.to,
    head: { from: line.from, to: line.to },
    body: { ...notes.body },
  }
  return n
}

/** A memo with its place as written, kept apart from every element of the page. */
export function pageMemo(memo: ProjectedMemo, findings: Finding[]): PageMemo {
  const { line } = memo.open
  const at = line.index + 1
  const { findings: said, ...place } = memoAttributes(line.text, line.from)
  for (const { code, from, to } of said)
    findings.push({ level: 'warning', code, line: at, range: { from, to } })
  if (!memo.closed) findings.push({ level: 'error', code: 'unclosed-memo', line: at })
  const { from, to, head, body, closed } = memo
  return { from, to, head: { ...head }, body: { ...body }, closed, line: at, ...place }
}

/**
 * A memo as the editor's canvas places it (LANG-048), in logical pixels of the page, which may lie
 * off the page, with its ranges relative to the text it was read from.
 */
export interface PlacedMemo {
  from: number
  to: number
  /** The opening `:::` line, where its attributes are written. */
  head: { from: number; to: number }
  body: { from: number; to: number }
  /** Its text, without a `\\` written to keep a line from ending it. */
  text: string
  x: number
  y: number
  /** Its width when written; otherwise the editor's default. */
  w?: number
  /** Its height when written; otherwise as tall as its text. */
  h?: number
  collapsed: boolean
  closed: boolean
  /** Each length as written, so an edit keeps its unit. */
  written: { x?: MemoLength; y?: MemoLength; w?: MemoLength; h?: MemoLength }
}

/** A page's memo placed on a page of `size`, its text read from `source`. */
export function placedMemo(
  m: PageMemo,
  source: string,
  size: { width: number; height: number },
): PlacedMemo {
  const length = (v: MemoLength | undefined, side: number) =>
    v === undefined ? undefined : v.unit === '%' ? (v.n * side) / 100 : v.n
  const w = length(m.w, size.width)
  const h = length(m.h, size.height)
  const written = Object.fromEntries(
    (['x', 'y', 'w', 'h'] as const).flatMap((key) => (m[key] ? [[key, m[key]]] : [])),
  )
  return {
    from: m.from,
    to: m.to,
    head: { ...m.head },
    body: { ...m.body },
    text: memoText(source.slice(m.body.from, m.body.to)),
    x: length(m.x, size.width) ?? 0,
    y: length(m.y, size.height) ?? 0,
    ...(w === undefined ? {} : { w }),
    ...(h === undefined ? {} : { h }),
    collapsed: m.collapsed,
    closed: m.closed,
    written,
  }
}
