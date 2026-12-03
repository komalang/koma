import type { Slide } from '../../core/model/deck'
import { noteSegments } from '../../core/notes/asides'
import { withoutComments } from '../../core/notes/comments'
import { noteDirections } from '../../core/notes/directions'
import { parseMarkdownContent } from '../../core/notes/read'

export interface NoteRun {
  text: string
  quiet?: true
}

/**
 * Keep the authored notes text. Stage directions read `[…]`, and unspoken `[[` blocks are kept as
 * quiet memo runs without their delimiters and indent (LANG-004).
 */
export function pptxNotes(slide: Slide): NoteRun[] {
  const runs: NoteRun[] = []
  for (const note of slide.content.notes)
    for (const segment of noteSegments(slide.content.text.slice(note.body.from, note.body.to))) {
      const text = withoutComments(segment.text, true).trim()
      if (!text) continue
      if (runs.length) runs.push({ text: '\n\n' })
      const directions = noteDirections(text, parseMarkdownContent(text, true).tree)
      const plain = (text: string): NoteRun => (segment.aside ? { text, quiet: true } : { text })
      let from = 0
      for (const direction of directions) {
        runs.push(plain(text.slice(from, direction.from)), {
          text: `[${direction.label}]`,
          quiet: true,
        })
        from = direction.to
      }
      runs.push(plain(text.slice(from)))
    }
  return runs
}

function escapeXml(text: string) {
  const valid = Array.from(text).filter((character) => {
    const code = character.codePointAt(0) ?? 0
    return (
      code === 9 ||
      code === 10 ||
      code === 13 ||
      (code >= 32 && code <= 0xd7ff) ||
      (code >= 0xe000 && code <= 0xfffd) ||
      code >= 0x10000
    )
  })
  return valid.join('').replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
}

/** PptxGenJS emits one plain run for the body placeholder. Only replace that run. */
export function stylePptxNotes(xml: string, runs: readonly NoteRun[]) {
  const rendered = runs
    .filter(({ text }) => text !== '')
    .map(({ text, quiet }) => {
      const props = quiet
        ? '<a:rPr lang="en-US" i="1"><a:solidFill><a:schemeClr val="tx1"><a:tint val="58000"/></a:schemeClr></a:solidFill></a:rPr>'
        : '<a:rPr lang="en-US" dirty="0"/>'
      return `<a:r>${props}<a:t xml:space="preserve">${escapeXml(text)}</a:t></a:r>`
    })
    .join('')
  return xml.replace(
    /(<p:ph type="body" idx="1"\/><\/p:nvPr><\/p:nvSpPr><p:spPr\/><p:txBody><a:bodyPr\/><a:lstStyle\/><a:p>)<a:r>.*?<\/a:r>/s,
    (_run, prefix: string) => prefix + rendered,
  )
}
