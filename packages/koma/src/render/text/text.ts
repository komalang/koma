/**
 * Text in the core tree to HTML (RND-002, ADR-0014): the blocks and inline content of a slide,
 * with raw HTML sanitised (`sanitize.ts`). Only blocks at the top of the flow or of a box carry
 * their range (`attributes`); nested blocks do not need one.
 */

import { printValue } from '../../core/lang/core'
import { readInlineTextStyle } from '../../core/lang/css/element-style'
import { semanticHeadingLevel } from '../../core/lang/parser/line-marks'
import { attr, type Child, isNode, type Node, text, textOf, type Value } from '../../core/lang/tree'
import { pdfPage } from '../../core/model/resources/pdf'
import { STAND_IN } from '../../core/model/resources/picture-size'
import { parseStepCue, stripStepCueMarker } from '../../core/notes/step-cue'
import { codeBlock } from '../code/code'
import type { RenderContext } from '../context'
import { escapeHtml, folderPath, imageSource, rangeAttributes, safeUrl, texEnd } from '../html'
import { renderMath } from '../math/math'
import { sanitizeHtml, slot } from '../sanitize'
import { keepDigitRuns } from './digit-dash'
import {
  JAPANESE,
  keepHyphenated,
  keepUnits,
  MATH_RUN,
  markBracketEdges,
  splitClosing,
  splitOpening,
  splitPhrase,
} from './typeset'

/** An attribute as it was written, or undefined. */
function written(n: Node, key: string): string | undefined {
  const v: Value | undefined = attr(n, key)
  if (v === undefined) return undefined
  return v.type === 'string' || v.type === 'word' ? v.value : printValue(v)
}

const isRawHtml = (c: Node) => c.head === 'raw' && text(c, 'format') === 'html'
const hasRawHtml = (cs: readonly Child[]): boolean =>
  cs.some((c) => isNode(c) && (isRawHtml(c) || hasRawHtml(c.children)))

/** Both edges of a paragraph, whose brackets the fallback for `text-spacing-trim` marks (THM-020). */
const PARAGRAPH = { start: true, end: true } as const

/** Its end alone, for words that follow something on their first line (a task's box, a label). */
const END = { start: false, end: true } as const

/**
 * The inline content of a paragraph, heading, table cell or task. Content with raw HTML is
 * sanitised as one piece, its math kept aside meanwhile. With `edges`, it is the whole of a
 * paragraph, and an opening bracket that starts it or a closing one that ends it is marked
 * (THM-020).
 */
export function renderInlines(
  cs: readonly Child[],
  context: RenderContext,
  edges?: { readonly start: boolean; readonly end: boolean },
): string {
  const cx = cs.some((c) => JAPANESE.test(textOf(c))) ? { ...context, japanese: true } : context
  let html: string
  if (!hasRawHtml(cs)) html = inlines(cs, cx)
  else {
    const slots: string[] = []
    html = sanitizeHtml(inlines(cs, { ...cx, slots }), cx, slots, true)
  }
  return edges ? markBracketEdges(html, edges) : html
}

const plain = (c: string, cx: RenderContext) => {
  const kept = escapeHtml(cx.japanese ? keepHyphenated(keepUnits(c)) : keepUnits(c))
  return cx.tableCell ? keepDigitRuns(kept) : kept
}

const isInlineMath = (c: Child | undefined): c is Node =>
  c !== undefined && isNode(c) && c.head === 'math'

/**
 * Inline content, each piece in turn. An inline formula is drawn with the opening mark just
 * before it, or else the phrase just before it, and the closing marks just after it in one
 * unbroken run, so a line never starts with its `、` or `）` nor ends with its `（` or its 「約」
 * (THM-001).
 */
function inlines(cs: readonly Child[], cx: RenderContext): string {
  const parts: string[] = []
  let carried = ''
  for (const [i, c] of cs.entries()) {
    if (typeof c === 'string') {
      let text = carried ? c.slice(carried.length) : c
      carried = ''
      let opening = ''
      if (isInlineMath(cs[i + 1])) {
        ;[text, opening] = splitOpening(text)
        if (!opening) [text, opening] = splitPhrase(text)
      }
      parts.push(plain(text, cx))
      if (opening) parts.push(`\u0000${plain(opening, cx)}`)
      continue
    }
    if (!isInlineMath(c)) {
      parts.push(inline(c, cx))
      continue
    }
    const next = cs[i + 1]
    const [closing] = typeof next === 'string' ? splitClosing(next) : ['']
    carried = closing
    const before = parts.at(-1)?.startsWith('\u0000') ? (parts.pop() ?? '').slice(1) : ''
    const math = inline(c, cx)
    parts.push(
      before || closing
        ? `<span class="${MATH_RUN}">${before}${math}${plain(closing, cx)}</span>`
        : math,
    )
  }
  return parts.join('')
}

/**
 * A paragraph that holds one inline formula and nothing else but spaces: a shape centres the
 * formula's own drawing rather than a line of text around it (LANG-041).
 */
function isMathOnly(cs: readonly Child[]): boolean {
  const pieces = cs.filter((c) => typeof c !== 'string' || c.trim() !== '')
  return pieces.length === 1 && isInlineMath(pieces[0])
}

const TAGS: Record<string, string> = { em: 'em', strong: 'strong', s: 'del', mark: 'mark' }

let pdfDrawing = 0

function image(n: Node, cx: RenderContext): string {
  // An alt not written is left out, not made empty: empty says the picture is decoration.
  const alt = written(n, 'alt')
  const url = written(n, 'src')
  const pdf = url === undefined ? undefined : pdfPage(url)
  if (pdf) {
    const key = `${folderPath(pdf.path) ?? pdf.path}#page=${pdf.page}`
    const svg = cx.images?.vectors?.get(key)
    const label = escapeHtml(alt ?? pdf.path)
    // The written alt alone is kept for outputs that describe the picture (EXP-002): the label
    // falls back to the file's path, which those outputs must not show.
    const written = alt === undefined ? '' : ` data-alt="${escapeHtml(alt)}"`
    if (svg)
      return `<span class="diagram pdf-figure"${written}>${svg
        .replaceAll('pdf-clip-', `pdf-clip-${++pdfDrawing}-`)
        .replace(
          '<svg ',
          `<svg role="img" aria-label="${label}" data-pdf-page="${pdf.page}" `,
        )}</span>`
    const error = cx.images?.vectorErrors?.get(key)
    return (
      '<span role="status" data-pdf-error="' +
      Boolean(error) +
      '">' +
      escapeHtml(pdf.path) +
      (error ? `: ${escapeHtml(error)}` : '…') +
      '</span>'
    )
  }
  const src = url === undefined ? null : imageSource(url, cx)
  if (src === null) return escapeHtml(alt ?? '')
  const rest = n.attrs
    .filter(([key]) => key !== 'src' && key !== 'alt')
    .map(([key]) => ` ${key}="${escapeHtml(written(n, key) ?? '')}"`)
  const said = alt === undefined ? '' : ` alt="${escapeHtml(alt)}"`
  // A stand-in for a picture still arriving says so (GH-004).
  const arriving = src.startsWith(STAND_IN) ? ' data-arriving=""' : ''
  return `<img src="${escapeHtml(src)}"${said}${arriving}${rest.join('')}>`
}

function inline(n: Node, cx: RenderContext): string {
  const tag = TAGS[n.head]
  if (tag) return `<${tag}>${inlines(n.children, cx)}</${tag}>`
  switch (n.head) {
    case 'note-direction': {
      const cue = parseStepCue(textOf(n))
      if (cue.isCue) {
        const body = inlines(stripStepCueMarker(n.children), cx).trim()
        // The written marks are apart from the memo, so a speaker's view can draw its own (PRS-002).
        const mark = (text: string) => `<span class="koma-note-step-mark">${text}</span>`
        const label = body ? `${mark('[▸\u00a0')}${body}${mark(']')}` : mark('[▸]')
        return `<span class="koma-note-direction koma-note-step-cue" data-step-cue="">${label}</span>`
      }
      return `<span class="koma-note-direction">[${inlines(n.children, cx)}]</span>`
    }
    case 'code':
      return `<code>${escapeHtml(textOf(n))}</code>`
    case 'link': {
      const href = safeUrl(written(n, 'href') ?? '')
      const label = inlines(n.children, cx)
      if (href === null) return label
      const title = written(n, 'title')
      const titled = title === undefined ? '' : ` title="${escapeHtml(title)}"`
      // Where it is written, for its card on the canvas to edit it (BOX-017).
      const at =
        n.at && cx.ranges !== false
          ? ` data-link-from="${n.at.from}" data-link-to="${n.at.to}"`
          : ''
      return `<a href="${escapeHtml(href)}"${titled}${at}>${label}</a>`
    }
    case 'img':
      return image(n, cx)
    case 'br':
      return '<br>'
    case 'span': {
      // Keep the existing span attributes for folder themes that select them as raw CSS.
      const classes = escapeHtml((written(n, 'class') ?? '').replace(/(^| )chip(?= |$)/g, '$1tag'))
      const css = readInlineTextStyle(written(n, 'style') ?? '').css
      const style = css ? ` style="${escapeHtml(css)}"` : ''
      return `<span class="koma-span" data-tag="span" data-koma-classes="${classes}"${style}>${inlines(n.children, cx)}</span>`
    }
    case 'fnref': {
      const name = written(n, 'label') ?? ''
      // A mark with no note is drawn as written (LYT-012).
      if (!cx.footnotes?.has(name)) return escapeHtml(`[^${name}]`)
      return `<span class="footnote-ref">${escapeHtml(cx.footnoteLabels?.get(name) ?? name)}</span>`
    }
    case 'raw':
      if (text(n, 'format') === 'entity') return textOf(n)
      return cx.slots ? textOf(n) : escapeHtml(textOf(n))
    case 'math': {
      const math = renderMath(textOf(n), false, cx.mathRenderer)
      const end = n.at?.body?.to ?? n.at?.to ?? 0
      return `<span class="math"${texEnd(end, cx)}>${cx.slots ? slot(cx.slots, math) : math}</span>`
    }
    default:
      return inlines(n.children, cx)
  }
}

const blocks = (cs: readonly Child[], cx: RenderContext) =>
  cs.map((c) => (isNode(c) ? renderBlockNode(c, cx, '') : '')).join('')

/** The classes and id written on a directive, with its name (FMT-023). */
function directive(n: Node, name: string): string {
  const classes = (written(n, 'class') ?? '').split(' ').filter(Boolean)
  const id = written(n, 'id')
  const names = ['directive', name, ...classes].map(escapeHtml).join(' ')
  return ` class="${names}"${id ? ` id="${escapeHtml(id)}"` : ''}`
}

const isCaption = (c: Child) => isNode(c) && c.head === 'div' && text(c, 'role') === 'caption'

/** A figure (FMT-021): its pictures, then its caption, which the theme puts below or above. */
function figure(n: Node, cx: RenderContext, attributes: string): string {
  const pictures = blocks(
    n.children.filter((c) => !isCaption(c)),
    cx,
  )
  const caption = n.children
    .filter(isCaption)
    .map((c) => (isNode(c) ? blocks(c.children, cx) : ''))
    .join('')
  const below = caption ? `<figcaption>${caption}</figcaption>` : ''
  // The caption goes over the pictures when the figure asks (FMT-026).
  const over = written(n, 'caption') === 'top' ? ' data-caption="top"' : ''
  return `<figure${directive(n, 'figure')}${attributes}${over}>${pictures}${below}</figure>`
}

/**
 * The step a block or a list item a box shows one at a time comes at, and how it enters, marked
 * as an element's are (LANG-045).
 */
export function stepMarks(n: Node, cx: RenderContext): string {
  const step = cx.steps?.get(n)
  const entrance = cx.entrances?.get(n)
  return (
    (step === undefined ? '' : ` data-step="${step}"`) +
    (entrance === undefined ? '' : ` data-step-effect="${entrance}"`)
  )
}

function listItem(c: Child, cx: RenderContext): string {
  if (!isNode(c)) return ''
  const checked = text(c, 'checked')
  const marks = stepMarks(c, cx)
  if (checked === undefined) return `<li${marks}>${blocks(c.children, cx)}</li>`
  // A task's words follow its box; the rest of the item is not drawn.
  const words = c.children[0]
  const rest = words && isNode(words) ? renderInlines(words.children, cx, END) : ''
  return `<li${marks}><input type="checkbox" disabled${checked === 'true' ? ' checked' : ''}>${rest}</li>`
}

/** A row's cells, each marked with its row (0 for the header) and column (TBL-006). */
function tableRow(row: Node, cx: RenderContext, index: number): string {
  const cells = row.children.filter(isNode).map((cell, column) => {
    const side = text(cell, 'align')
    const marks = `${side ? ` class="align-${side}"` : ''} data-row="${index}" data-col="${column}"`
    const inner = renderInlines(cell.children, { ...cx, tableCell: true }, PARAGRAPH).trim()
    return `<${cell.head}${marks}>${inner}</${cell.head}>`
  })
  return `<tr>${cells.join('')}</tr>`
}

function table(n: Node, cx: RenderContext, attributes: string): string {
  const rows = n.children.filter(isNode)
  const header = rows.filter((row) => text(row, 'head') === 'true')
  const body = rows.filter((row) => text(row, 'head') !== 'true')
  const head = header.map((row) => `<thead>${tableRow(row, cx, 0)}</thead>`).join('')
  const html = body.map((row, index) => tableRow(row, cx, index + 1)).join('')
  return `<table${attributes}>${head}${html ? `<tbody>${html}</tbody>` : ''}</table>`
}

/** One block of the core tree as HTML. */
export function renderBlockNode(n: Node, cx: RenderContext, attributes: string): string {
  switch (n.head) {
    case 'h': {
      const sourceLevel = Number(written(n, 'level')) || 1
      const level = semanticHeadingLevel(sourceLevel, cx.headingScope)
      const inner = renderInlines(n.children, cx, PARAGRAPH).trim()
      const role = cx.headingScope ? ` class="heading heading-${sourceLevel}"` : ''
      return `<h${level}${role}${attributes}>${inner}</h${level}>`
    }
    case 'p': {
      const mathOnly = isMathOnly(n.children) ? ' data-math-only' : ''
      return `<p${attributes}${mathOnly}>${renderInlines(n.children, cx, PARAGRAPH)}</p>`
    }
    case 'fn': {
      const label = written(n, 'label') ?? ''
      const name = escapeHtml(cx.footnoteLabels?.get(label) ?? label)
      const identity = cx.footnoteLabels ? ` data-footnote-id="${escapeHtml(label)}"` : ''
      const join = cx.footnoteLabels ? '&#160;' : ' '
      const body = n.at?.body
      const range = body ? rangeAttributes(body.from, body.to, cx) : ''
      return `<p class="footnote"${attributes}><span class="footnote-label"${identity}>${name}</span><span class="footnote-text"${range}>${join}${renderInlines(n.children, cx, END)}</span></p>`
    }
    case 'ul':
    case 'ol': {
      const start = written(n, 'start')
      const items = n.children.map((c) => listItem(c, cx)).join('')
      return `<${n.head}${start ? ` start="${start}"` : ''}${attributes}>${items}</${n.head}>`
    }
    case 'dl': {
      // A term is its words; a description holds its paragraph's words (LANG-030).
      const parts = n.children
        .filter(isNode)
        .map((part) =>
          part.head === 'dt'
            ? `<dt>${renderInlines(part.children, cx, PARAGRAPH)}</dt>`
            : `<dd>${part.children
                .filter(isNode)
                .map((p, index, all) =>
                  renderInlines(p.children, cx, {
                    start: index === 0,
                    end: index === all.length - 1,
                  }),
                )
                .join('')}</dd>`,
        )
        .join('')
      return `<dl${attributes}>${parts}</dl>`
    }
    case 'quote':
      return `<blockquote${attributes}>${blocks(n.children, cx)}</blockquote>`
    case 'pre':
      return codeBlock(written(n, 'lang') ?? '', written(n, 'meta') ?? '', textOf(n), attributes)
    case 'hr':
      return `<hr${attributes}>`
    case 'table':
      return table(n, cx, attributes)
    case 'eq': {
      let end = n.at?.body?.to ?? n.at?.to ?? 0
      const start = n.at?.body?.from ?? n.at?.from ?? 0
      // A Koma payload may retain only the whole math range. Skip its closing
      // fence and structural indentation when locating the end of the TeX.
      while (end > start && /[\t\r\n ]/.test(cx.text[end - 1] ?? '')) end--
      if (!n.at?.body && end - start >= 4 && cx.text.slice(end - 2, end) === '$$') end -= 2
      while (end > start && /[\t\r\n ]/.test(cx.text[end - 1] ?? '')) end--
      return `<div class="math math-display"${attributes}${texEnd(end, cx)}>${renderMath(textOf(n), true, cx.mathRenderer)}</div>`
    }
    case 'figure':
      return figure(n, cx, attributes)
    case 'div':
      return `<div${directive(n, written(n, 'name') ?? '')}${attributes}>${blocks(n.children, cx)}</div>`
    case 'raw': {
      const format = text(n, 'format')
      if (format === 'html')
        return `<div class="html"${attributes}>${sanitizeHtml(textOf(n), cx)}</div>`
      if (format === 'markdown')
        return `<pre class="raw"${attributes}>${escapeHtml(textOf(n))}</pre>`
      // References and comments are not drawn.
      return ''
    }
    default:
      // Notes inside another block are not drawn (FMT-010).
      return ''
  }
}
