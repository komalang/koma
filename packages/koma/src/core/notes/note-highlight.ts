/**
 * Speaker notes as coloured parts, for the notes field (FP-008, LANG-018): what the notes reader
 * reads, so a stage direction, an unspoken block or a comment is coloured as one exactly when it
 * is read as one (LANG-003, LANG-004). Markdown's marks are tagged apart from what they make, so
 * they can recede. The tags say what a piece is; the field's look picks the colours.
 */
import type { SyntaxTag } from '../lang/tokens'
import { asideText, noteParts } from './asides'
import { noteLineKinds } from './comments'
import { noteTree } from './read'

/** The parts of notes that are coloured: the source's own tags for the same things. */
type NoteTag = Extract<
  SyntaxTag,
  | 'heading'
  | 'strong'
  | 'em'
  | 'strike'
  | 'code'
  | 'code-block'
  | 'math'
  | 'link'
  | 'url'
  | 'mark'
  | 'comment'
>

interface NoteToken {
  from: number
  to: number
  tag: NoteTag
}

interface NoteRange {
  from: number
  to: number
}

export interface NoteHighlight {
  /** Coloured pieces in order, without overlaps, none across a line break. */
  tokens: NoteToken[]
  /** Each `[[…]]` stage direction, brackets included; the tokens inside it go on colouring it. */
  directions: NoteRange[]
  /** Each unspoken block, from the start of its `[[` line to the end of its last line. */
  asides: NoteRange[]
}

/** The tag of a node of the notes tree, or none when only what it holds is coloured. */
const NODE_TAGS: Record<string, NoteTag> = {
  ATXHeading1: 'heading',
  ATXHeading2: 'heading',
  ATXHeading3: 'heading',
  ATXHeading4: 'heading',
  ATXHeading5: 'heading',
  ATXHeading6: 'heading',
  SetextHeading1: 'heading',
  SetextHeading2: 'heading',
  StrongEmphasis: 'strong',
  Emphasis: 'em',
  Strikethrough: 'strike',
  InlineCode: 'code',
  FencedCode: 'code-block',
  CodeBlock: 'code-block',
  InlineMath: 'math',
  MathBlock: 'math',
  Link: 'link',
  Image: 'link',
  URL: 'url',
  HeaderMark: 'mark',
  EmphasisMark: 'mark',
  StrikethroughMark: 'mark',
  CodeMark: 'mark',
  LinkMark: 'mark',
  ListMark: 'mark',
  QuoteMark: 'mark',
  MathMark: 'mark',
  TaskMarker: 'mark',
}

/** The notes body `text` as coloured parts (FP-008). */
export function highlightNotes(text: string): NoteHighlight {
  const tags = new Array<NoteTag | undefined>(text.length).fill(undefined)
  const paint = (from: number, to: number, tag: NoteTag) => tags.fill(tag, from, to)
  const directions: NoteRange[] = []
  // The reader's own nodes, outermost first, so each character takes the innermost one.
  noteTree(text).iterate({
    enter(node) {
      if (node.name === 'NoteDirection') {
        directions.push({ from: node.from, to: node.to })
        paint(node.from, node.from + 2, 'mark')
        paint(node.to - 2, node.to, 'mark')
        return
      }
      // A backslash that keeps a mark as text, `\[[` among them, recedes like a mark.
      if (node.name === 'Escape') {
        paint(node.from, node.from + 1, 'mark')
        return
      }
      // Brackets with no address, `[like this]`, are words, not a link.
      const link = node.name === 'LinkMark' ? node.node.parent : node.node
      if ((link?.name === 'Link' || link?.name === 'Image') && !link.getChild('URL')) return
      const tag = NODE_TAGS[node.name]
      if (tag) paint(node.from, node.to, tag)
    },
  })
  // Unspoken blocks and comments, as the notes are read (LANG-003, LANG-004): a comment is so
  // past a block's structural indent, and the fences of each part are its own.
  const asides: NoteRange[] = []
  const comments: NoteRange[] = []
  for (const part of noteParts(text)) {
    const lines = part.lines.map((line) => {
      const bare = line.text.replace(/\r$/, '')
      return part.aside ? asideText(bare, part.indent) : bare
    })
    noteLineKinds(lines).forEach((kind, at) => {
      const line = part.lines[at]
      const written = lines[at]
      if (kind !== 'comment' || !line || written === undefined) return
      const end = line.from + line.text.replace(/\r$/, '').length
      comments.push({ from: end - written.length, to: end })
    })
    if (!part.aside || !part.open) continue
    const last = part.close ?? part.lines.at(-1) ?? part.open
    asides.push({ from: part.open.from, to: last.from + last.text.replace(/\r$/, '').length })
    for (const delimiter of [part.open, part.close])
      if (delimiter) paint(delimiter.from, delimiter.from + 2, 'mark')
  }
  for (const comment of comments) paint(comment.from, comment.to, 'comment')
  const tokens: NoteToken[] = []
  for (let from = 0; from < text.length; ) {
    const tag = tags[from]
    let to = from + 1
    if (tag && text[from] !== '\n') {
      while (to < text.length && tags[to] === tag && text[to] !== '\n') to++
      tokens.push({ from, to, tag })
    }
    from = to
  }
  return {
    tokens: tokens.filter((token) => text.slice(token.from, token.to).trim() !== ''),
    directions: directions.filter(
      (direction) =>
        !comments.some((comment) => comment.from < direction.to && direction.from < comment.to),
    ),
    asides,
  }
}
