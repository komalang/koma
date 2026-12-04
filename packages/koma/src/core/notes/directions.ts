import type { MarkdownConfig } from '@lezer/markdown'

import { matchNoteDirection } from '../lang/parser/note-direction'

/**
 * Speaker notes alone recognise `[[…]]` as an unspoken stage direction in plain words
 * (LANG-004). What is inside is never read as a pause or any other instruction.
 */
export const noteDirectionSyntax: MarkdownConfig = {
  defineNodes: ['NoteDirection', 'NoteDirectionLabel'],
  parseInline: [
    {
      name: 'NoteDirection',
      before: 'Link',
      parse(cx, next, from) {
        if (next !== 91 || cx.char(from + 1) !== 91) return -1
        const match = matchNoteDirection(cx.text, from - cx.offset)
        if (!match) return -1
        const labelFrom = cx.offset + match.labelFrom
        const labelTo = cx.offset + match.labelTo
        const label = cx.text.slice(labelFrom - cx.offset, labelTo - cx.offset)
        const children = [
          cx.elt('NoteDirectionLabel', labelFrom, labelTo, cx.parser.parseInline(label, labelFrom)),
        ]
        return cx.addElement(cx.elt('NoteDirection', from, cx.offset + match.to, children))
      },
    },
  ],
}

export interface DirectionRange {
  from: number
  to: number
  /** The words the direction shows, trimmed. */
  label: string
}

/** The ranges as authored, excluding Markdown code and escaped literal brackets. */
export function noteDirections(text: string, tree: import('@lezer/common').Tree): DirectionRange[] {
  const found: DirectionRange[] = []
  tree.iterate({
    enter(node) {
      if (node.name !== 'NoteDirection') return
      const label = node.node.getChild('NoteDirectionLabel')
      if (label)
        found.push({ from: node.from, to: node.to, label: text.slice(label.from, label.to) })
      return false
    },
  })
  return found
}
