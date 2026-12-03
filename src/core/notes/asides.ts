import { asideText, noteParts } from '../lang/parser/notes-parts'

export { asideText, noteParts }

export interface NoteSegment {
  /** The Markdown as written, or, for an unspoken block, without its delimiters and indent. */
  text: string
  /** An unspoken `[[` … `]]` block. */
  aside: boolean
}

/** A notes body in reading order: Markdown to read, and unspoken blocks between. */
export function noteSegments(body: string): NoteSegment[] {
  return noteParts(body).map((part) =>
    part.aside
      ? {
          text: part.lines
            .map((line) => asideText(line.text.replace(/\r$/, ''), part.indent))
            .join('\n'),
          aside: true,
        }
      : { text: part.lines.map((line) => line.text).join('\n'), aside: false },
  )
}
