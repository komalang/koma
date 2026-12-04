/**
 * The colours of the blocks the reader keeps whole on a page: notes (LANG-004) and memos
 * (LANG-048). Their marks are delimiters, a memo's opener holds attributes, and their text is
 * opaque, read neither as Markdown nor as elements (LANG-018).
 */

import type { Line } from '../parser/line-kinds'
import { startsBlock } from '../parser/line-marks'
import { closeMath } from '../parser/markdown/markdown-marks'
import { memoOpener } from '../parser/memo-lines'
import { matchNoteDirection } from '../parser/note-direction'
import {
  asideText,
  type NoteLineKind,
  type NotePart,
  noteLineKinds,
  noteParts,
} from '../parser/notes-parts'
import { textValue } from '../parser/tag'

type BlockTag =
  | 'notes-rule'
  | 'notes'
  | 'notes-direction'
  | 'notes-direction-mark'
  | 'notes-aside'
  | 'comment'
  | 'memo-rule'
  | 'memo'
  | 'attr-name'
  | 'separator'
  | 'attr-number'
  | 'attr-string'
export interface BlockSpan {
  from: number
  to: number
  tag: BlockTag
}
type Edge = 'open' | 'body' | 'close'

/** Notes body roles use the reader's block boundaries and preserve the authored offsets. */
function noteBodySpans(body: string, offset: number): BlockSpan[] {
  const out: BlockSpan[] = []
  const add = (from: number, to: number, tag: BlockTag) => {
    if (to > from) out.push({ from: offset + from, to: offset + to, tag })
  }
  for (const part of noteParts(body)) {
    const lines = part.lines.map((line) => asideText(line.text, part.indent))
    const kinds = noteLineKinds(lines)
    const directions = part.aside ? [] : [...spokenDirections(part, body, kinds)]
    let directionIndex = 0
    if (part.open) add(part.open.from, part.open.from + 2, 'notes-direction-mark')
    for (const [index, line] of part.lines.entries()) {
      const kind = kinds[index]
      if (kind === 'comment') {
        add(line.to - (lines[index]?.length ?? 0), line.to, 'comment')
      } else if (part.aside) {
        add(line.from, line.to, 'notes-aside')
      } else if (kind === 'text') {
        let previous = line.from
        for (;;) {
          const direction = directions[directionIndex]
          if (!direction || direction.from >= line.to) break
          add(previous, direction.from, 'notes')
          add(direction.from, direction.from + 2, 'notes-direction-mark')
          add(direction.from + 2, direction.to - 2, 'notes-direction')
          add(direction.to - 2, direction.to, 'notes-direction-mark')
          previous = direction.to
          directionIndex++
        }
        add(previous, line.to, 'notes')
      } else {
        add(line.from, line.to, 'notes')
      }
    }
    if (part.close) add(part.close.from, part.close.from + 2, 'notes-direction-mark')
  }
  return out
}

/** A code span may cross a line in one paragraph, while a direction stays on its own line. */
function* spokenDirections(part: NotePart, body: string, kinds: readonly NoteLineKind[]) {
  let first = 0
  while (first < part.lines.length) {
    const start = part.lines[first]
    if (!start || kinds[first] !== 'text' || !start.text.trim()) {
      first++
      continue
    }
    let last = first + 1
    while (last < part.lines.length) {
      const next = part.lines[last]
      if (!next || kinds[last] !== 'text' || !next.text.trim() || startsBlock(next.text)) break
      last++
    }
    const end = part.lines[last - 1]?.to ?? start.to
    const paragraph = body.slice(start.from, end)
    if (paragraph.includes('[['))
      for (const direction of inlineDirections(paragraph))
        yield { from: start.from + direction.from, to: start.from + direction.to }
    first = last
  }
}

function* inlineDirections(text: string) {
  const codeEnds = new Map<number, number>()
  const nextByLength = new Map<number, number>()
  for (const run of [...text.matchAll(/`+/g)].reverse()) {
    const length = run[0].length
    const next = nextByLength.get(length)
    if (next !== undefined) codeEnds.set(run.index, next + length)
    nextByLength.set(length, run.index)
  }
  for (let at = 0; at < text.length; ) {
    const char = text[at]
    if (char === '\\' && /[\\`[\]$]/.test(text[at + 1] ?? '')) {
      at += 2
      continue
    }
    const codeEnd = codeEnds.get(at)
    if (codeEnd !== undefined) {
      at = codeEnd
      continue
    }
    if (char === '$') {
      const end = closeMath(text, at)
      if (end >= 0) {
        at = end + 1
        continue
      }
    }
    const direction = char === '[' ? matchNoteDirection(text, at) : undefined
    if (direction) {
      yield direction
      at = direction.to
    } else {
      at++
    }
  }
}

/** Colour a notes block once from its opening line, and its closing delimiter separately. */
export function noteSpans(source: string, line: Extract<Line, { kind: 'notes' }>): BlockSpan[] {
  if (line.edge === 'body') return []
  const end = line.from + line.text.indexOf('"""') + 3
  const spans: BlockSpan[] = [{ from: line.from, to: end, tag: 'notes-rule' }]
  if (line.text.slice(end - line.from).trim()) spans.push({ from: end, to: line.to, tag: 'notes' })
  const body = line.block?.body
  if (body && body.to > body.from) {
    const to = body.to + Number(source[body.to] === '\r')
    spans.push(...noteBodySpans(source.slice(body.from, to), body.from))
  }
  return spans
}

/** A memo's line: its `:::` marks, its opener's attributes, or its text (LANG-048). */
export function memoSpans(text: string, from: number, to: number, edge: Edge): BlockSpan[] {
  const marks = /^﻿?:{3,}/.exec(text)
  if (edge === 'body' || !marks) return to > from ? [{ from, to, tag: 'memo' }] : []
  const spans: BlockSpan[] = [{ from, to: from + marks[0].length, tag: 'memo-rule' }]
  const bom = text.startsWith('﻿') ? 1 : 0
  if (edge === 'open')
    for (const token of memoOpener(text.slice(bom)) ?? []) {
      const at = from + bom + token.at
      const eq = token.t.indexOf('=')
      const value = textValue(token.t.slice(0, eq), token.t.slice(eq + 1))
      const numeric = value.type === 'number' || value.type === 'length'
      spans.push(
        { from: at, to: at + eq, tag: 'attr-name' },
        { from: at + eq, to: at + eq + 1, tag: 'separator' },
        {
          from: at + eq + 1,
          to: at + token.t.length,
          tag: numeric ? 'attr-number' : 'attr-string',
        },
      )
    }
  return spans
}
