/**
 * Markdown written inside an HTML slide show (IO-018): remark.js's `<textarea>` and Reveal.js's
 * `data-markdown` sections. It goes through the same Markdown translation as Marp, Slidev and
 * Quarto (IO-016) once what it must not carry is taken out: scripts and styles with their
 * content, every other HTML tag (its text kept), pictures outside the document's folder, and
 * links to anything but the web or mail.
 */
import { fencedLines } from '../slides/body'
import { emptyDraft, liftSubtitle, type PageDraft, type Reading } from '../slides/reading'
import { linkedPicture, quote, safeLink, safePicturePath } from './common'

type Warn = Pick<Reading, 'warn' | 'keep'>

const BLOCKS = /<(script|style)\b[^>]*>[\s\S]*?(?:<\/\1\s*>|$)/gi
const TAG = /<\/?[A-Za-z][\w.:-]*(?:\s[^<>]*)?\/?>/g
const IMG = /<img\b([^<>]*)>/gi
// A destination may hold one level of parentheses, as `javascript:alert(1)` does.
const TARGET = String.raw`\(\s*<?((?:[^()\s<>]|\([^()\s]*\))*)>?(?:\s+"[^"\n]*")?\s*\)`
const PICTURE = new RegExp(String.raw`!\[([^\]\n]*)\]` + TARGET, 'g')
const LINK = new RegExp(String.raw`(?<!!)\[([^\]\n]*)\]` + TARGET, 'g')
const REMARK_CLASS = /\.([A-Za-z][\w-]*)\[([^[\]\n]*)\]/g

function attribute(tag: string, key: string): string | undefined {
  const match = new RegExp(`\\b${key}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i').exec(tag)
  return match ? (match[1] ?? match[2] ?? match[3]) : undefined
}

function picture(alt: string, source: string, reading: Warn): string {
  const path = safePicturePath(source)
  if (!path) {
    reading.warn('picture-outside', { path: quote(source) })
    return ''
  }
  reading.warn('picture-linked', { path: quote(source) })
  return `\n${reading.keep(linkedPicture(path, alt))}\n`
}

/** One line outside code, with its inline code spans kept as they are. */
function cleanLine(line: string, reading: Warn, remark: boolean): string {
  return line
    .split(/(`+[^`]*`+)/)
    .map((part, index) => {
      if (index % 2) return part
      let text = part.replace(IMG, (tag) => {
        const alt = attribute(tag, 'alt') ?? ''
        return `![${alt}](${attribute(tag, 'src') ?? ''})`
      })
      if (text.search(TAG) >= 0) reading.warn('html-elements-text')
      text = text.replace(TAG, '')
      text = text.replace(PICTURE, (_, alt: string, source: string) =>
        picture(alt, source, reading),
      )
      text = text.replace(LINK, (whole, label: string, target: string) => {
        if (!/^[a-z][a-z\d+.-]*:/i.test(target) || safeLink(target)) return whole
        reading.warn('link-not-carried', { target: quote(target) })
        return label
      })
      if (remark && text.search(REMARK_CLASS) >= 0) {
        reading.warn('remark-class-styling')
        text = text.replace(REMARK_CLASS, '$2')
      }
      return text
    })
    .join('')
}

/** Markdown with what an untrusted page must not carry taken out (IO-020). */
export function cleanMarkdown(text: string, reading: Warn, remark = false): string {
  const unscripted = text.replace(BLOCKS, () => {
    reading.warn('scripts-and-styles')
    return ''
  })
  const lines = unscripted.split('\n')
  const fenced = fencedLines(lines)
  const out: string[] = []
  lines.forEach((line, at) => {
    if (fenced[at]) {
      out.push(line)
      return
    }
    const math = /^(\s*)\$\$(.+)\$\$\s*$/.exec(line)
    const cleaned = math
      ? [`${math[1]}$$`, `${math[1]}${(math[2] ?? '').trim()}`, `${math[1]}$$`]
      : cleanLine(line, reading, remark).split('\n')
    // What is taken out leaves no run of blank lines behind.
    for (const kept of cleaned) if (kept.trim() || out.at(-1)?.trim()) out.push(kept)
  })
  return out.join('\n').trim()
}

/**
 * A page's Markdown as a draft: a heading opening it is the title, the rest the body. A cover
 * whose body is one line takes it as its subtitle.
 */
export function markdownDraft(text: string, cover: boolean): PageDraft {
  const draft = emptyDraft()
  const lines = text.split('\n')
  const first = lines.findIndex((line) => line.trim())
  const heading =
    first < 0 ? null : /^ {0,3}#{1,6}[ \t]+(.+?)(?:[ \t]+#+)?[ \t]*$/.exec(lines[first] ?? '')
  if (heading) {
    draft.title = heading[1] ?? ''
    lines.splice(first, 1)
  }
  if (cover) draft.layout = 'cover'
  const body = lines.join('\n').trim()
  if (body) draft.parts.push({ kind: 'markdown', text: body })
  liftSubtitle(draft)
  return draft
}

/** Text with the indent its lines share removed, as Reveal.js reads a `<textarea>`. */
export function dedent(text: string): string {
  const lines = text.replace(/^\n+/, '').replace(/\s+$/, '').split('\n')
  const indent = Math.min(
    ...lines.filter((line) => line.trim()).map((line) => /^[ \t]*/.exec(line)?.[0].length ?? 0),
  )
  return Number.isFinite(indent) ? lines.map((line) => line.slice(indent)).join('\n') : ''
}
