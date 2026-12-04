import { text as attrText } from '../core/lang/tree'
import type { Slide } from '../core/model/deck'
import { noteSegments } from '../core/notes/asides'
import { withoutComments } from '../core/notes/comments'
import { parseMarkdownContent } from '../core/notes/read'
import type { RenderContext } from './context'
import type { RenderOptions } from './slide'
import { renderBlockNode } from './text/text'

/**
 * A slide's speaker-note bodies as Markdown flow, without page or layout interpretation. Unspoken
 * `[[` blocks are drawn as quiet blocks between what is read (LANG-004).
 */
export function renderNotes(slide: Slide, options: RenderOptions = {}): string {
  const groups: { text: string; aside: boolean }[] = []
  for (const note of slide.content.notes)
    for (const segment of noteSegments(slide.content.text.slice(note.body.from, note.body.to))) {
      const text = withoutComments(segment.text)
      const previous = groups.at(-1)
      if (!segment.aside && previous && !previous.aside) previous.text += `\n\n${text}`
      else groups.push({ text, aside: segment.aside })
    }
  return groups
    .map(({ text, aside }) => {
      const drawn = renderNoteGroup(text, options)
      return drawn && aside ? `<div class="koma-note-silent">${drawn}</div>` : drawn
    })
    .join('')
}

function renderNoteGroup(text: string, options: RenderOptions) {
  if (text.trim() === '') return ''
  const { blocks } = parseMarkdownContent(text, true)
  const footnotes = new Set(
    blocks.filter((block) => block.head === 'fn').map((block) => attrText(block, 'label') ?? ''),
  )
  const cx: RenderContext = {
    mathRenderer: options.mathRenderer,
    text,
    base: options.base,
    images: options.images,
    footnotes,
    ranges: false,
  }
  return blocks.map((block) => renderBlockNode(block, cx, '')).join('')
}
