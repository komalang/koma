import type { Note, Slide } from '../deck-types'

/** The authored opening line, without its line ending (LANG-004). */
function noteOpening(slide: Slide, note: Note): string {
  return slide.content.text.slice(note.from, note.body.from).replace(/\r?\n$/, '')
}

export function hasAttributedNotes(slide: Slide): boolean {
  return slide.content.notes.some((note) => noteOpening(slide, note).slice(3).trim() !== '')
}
