/**
 * The text of an exported frame (EXP-002): a paragraph for each innermost
 * block, cut into runs where bold, italic or code begins or ends, with the
 * space and line height it is drawn with.
 */

import { numericFontWeight } from '../core/model/text-font-roles'
import { mathSource } from '../render/math/math'
import { faceOf, hexOf, MARKER_COLUMN, markerBandColor, markerOf, weightOf } from './look'
import { texText, texTextLoses } from './tex-text'

/** A paragraph, item, heading, code block or table row of a frame. */
export interface Paragraph {
  /** Horizontal alignment when it differs from the default. */
  align?: 'center' | 'right' | 'justify'
  runs: Run[]
  /** Its type size, in logical pixels. */
  fontSize: number
  /** The space drawn above it, from the frame's top or the paragraph before, in logical pixels. */
  spaceBefore: number
  /** The distance between its lines, in logical pixels, when the style sets one. */
  lineHeight?: number
  /** The kind of list it is an item of, if any, and how deep. */
  list?: 'bullet' | 'number' | undefined
  /** A bullet's own symbol (THM-008), or a number's CSS counter style such as `lower-alpha`. */
  bullet?: string
  level: number
  /**
   * For an item: how far its text is set in from the edge of its outermost list, where the text
   * beside the list starts, in logical pixels, as the slide draws it.
   */
  indent?: number
  /** The face it is set in, when PowerPoint can name it. */
  face?: string
  /**
   * A definition list's description (LANG-030): how far in, in logical pixels, its text starts
   * from the list's edge. Its first line starts at the edge and a tab takes it there, so a term
   * written before the tab stands beside it, and its other lines hang there.
   */
  hang?: number
}

/** A stretch of text with one look. */
interface Run {
  text: string
  bold?: boolean
  italic?: boolean
  underline?: boolean
  /** Struck through, as `~~text~~` is drawn (EXP-002). */
  strike?: boolean
  code?: boolean
  /** A footnote reference is raised and scaled, as on the slide. */
  superscript?: boolean
  subscript?: boolean
  /** Its colour, as six hex digits. */
  color?: string
  /** A character-level font override, in logical pixels and a PowerPoint font face. */
  fontSize?: number
  face?: string
  /** The language it is written in, as PowerPoint names it. */
  lang?: string
  /**
   * The shading behind it, as six hex digits: text with a class the theme draws on a ground,
   * such as `.chip`, which PowerPoint approximates with shaded text (LANG-011).
   */
  highlight?: string
  /** Where it leads, when it is a link to a web page or an address (EXP-002). */
  link?: { url: string; tooltip?: string }
  /** A formula whose text form does not look as it is drawn, as a root's bar (EXP-005). */
  plain?: true
}

// A heading in a koma of Koma text is a block of its own, though not an `h` element (LANG-017).
const KOMA_HEADING = '.koma .heading'
const BLOCKS = `p, li, dt, dd, h1, h2, h3, h4, h5, h6, ${KOMA_HEADING}, pre`
/** What is drawn as a picture rather than text: display formulas, diagrams and charts. */
const PICTURE = '.math-display, .diagram, [data-tag="chart"] > .koma-chart[data-chart-key]'
const HEADINGS = new Set(['H1', 'H2', 'H3', 'H4', 'H5', 'H6'])
/** A value such as the page number, which is a box of its own even where it sits in a slot. */
const VALUE = '.value[data-value]'

/**
 * The parts of a frame that become paragraphs, in order: the innermost
 * blocks (a list item's paragraph is one paragraph, not two), and the
 * pictures between them.
 */
function partsOf(element: HTMLElement): HTMLElement[] {
  if (element.matches(PICTURE)) return [element]
  const parts = [...element.querySelectorAll<HTMLElement>(`${BLOCKS}, ${PICTURE}`)].filter(
    (part) =>
      !part.closest(VALUE) &&
      // A table is a table of its own in PowerPoint, not paragraphs (EXP-002).
      (!part.closest('table') || !!part.closest('caption')) &&
      (part.matches(PICTURE)
        ? part.classList.contains('pdf-figure') || !part.parentElement?.closest(BLOCKS)
        : !part.querySelector(BLOCKS) && !part.closest(PICTURE)),
  )
  // A frame of nothing but a table has no paragraphs: the table goes on its own (EXP-002).
  if (parts.length === 0 && element.querySelector('table')) return []
  return parts.length > 0 ? parts : [element]
}

/** A rule along a cell's edge, in logical pixels. */
interface Rule {
  width: number
  color: string
}

/** A cell of an exported table, with the look it is drawn with. */
export interface Cell {
  /** The rules drawn over and under it, the table's own on its first and last rows. */
  top?: Rule
  bottom?: Rule
  /** The rules drawn at its left and right, as a table's `grid` style draws them (TBL-008). */
  left?: Rule
  right?: Rule
  text: string
  /** Inline formatting, when a Markdown cell contains supported text styles. */
  runs?: Run[]
  bold: boolean
  color?: string
  fill?: string
  align: 'left' | 'center' | 'right'
  valign?: 'middle' | 'bottom' | undefined
  fontSize: number
  /** The face it is set in, when PowerPoint can name it, rather than the file's default. */
  face?: string
  /** The space between its edges and its text, in logical pixels. */
  padding: { top: number; right: number; bottom: number; left: number }
  lang?: string
}

/** A table of a frame, in logical pixels from the frame's corner, by rows of cells and its columns' widths. */
export interface Table {
  x: number
  y: number
  w: number
  h: number
  columns: number[]
  /** Each row's height as drawn, which PowerPoint takes as the least it may be. */
  heights: number[]
  rows: Cell[][]
}

/** A panel drawn behind a block, as code has, in logical pixels from the frame's corner. */
export interface Panel {
  x: number
  y: number
  w: number
  h: number
  fill: string
}

/**
 * The panels behind a frame's code blocks, in their drawn colour (EXP-002), and the short rule a
 * theme stands a cover's or a section's subtitle under (THM-014).
 */
export function panelsOf(element: HTMLElement): Panel[] {
  const origin = element.getBoundingClientRect()
  const blocks = [...element.querySelectorAll<HTMLElement>('pre')].flatMap((pre) => {
    const fill = hexOf(getComputedStyle(pre).backgroundColor)
    if (!fill) return []
    const rect = pre.getBoundingClientRect()
    return [
      { x: rect.left - origin.left, y: rect.top - origin.top, w: rect.width, h: rect.height, fill },
    ]
  })
  const rule = headingRuleOf(element)
  return rule ? [rule, ...blocks] : blocks
}

const HEADING_RULE = '.koma:is([data-layout="cover"], [data-layout="section"])[data-tag="subtitle"]'

/** The short rule drawn before a cover's or a section's subtitle, where its theme draws one. */
function headingRuleOf(element: HTMLElement): Panel | undefined {
  if (!element.matches(HEADING_RULE)) return undefined
  const drawn = getComputedStyle(element, '::before')
  const fill = hexOf(drawn.backgroundColor)
  const w = Number.parseFloat(drawn.width)
  const h = Number.parseFloat(drawn.height)
  if (!fill || !(w > 0) || !(h > 0)) return undefined
  // The rule stands first in the subtitle, inside its padding and border, and after its own
  // margin where a theme centres it.
  const style = getComputedStyle(element)
  const margin = Number.parseFloat(drawn.marginLeft)
  return {
    x:
      Number.parseFloat(style.paddingLeft) +
      Number.parseFloat(style.borderLeftWidth) +
      (Number.isFinite(margin) ? margin : 0),
    y: Number.parseFloat(style.paddingTop) + Number.parseFloat(style.borderTopWidth),
    w,
    h,
    fill,
  }
}

/** A horizontal rule as drawn (LANG-011), in logical pixels from the frame's corner. */
export interface HorizontalRule {
  x: number
  y: number
  w: number
  /** Its thickness. */
  width: number
  color: string
}

/** The horizontal rules of a frame, `***` in the source, each a line of its drawn colour. */
export function horizontalRulesOf(element: HTMLElement): HorizontalRule[] {
  const origin = element.getBoundingClientRect()
  return [...element.querySelectorAll<HTMLElement>('hr')].flatMap((hr) => {
    const style = getComputedStyle(hr)
    const rect = hr.getBoundingClientRect()
    const border = style.borderTopStyle !== 'none' && Number.parseFloat(style.borderTopWidth) > 0
    const color = hexOf(border ? style.borderTopColor : style.backgroundColor)
    const width = border ? Number.parseFloat(style.borderTopWidth) : rect.height
    if (!color || !(width > 0) || rect.width <= 0) return []
    return [
      {
        x: rect.left - origin.left,
        y: rect.top - origin.top + width / 2,
        w: rect.width,
        width,
        color,
      },
    ]
  })
}

/** CSS-generated brackets are not included in textContent. */
function textWithFootnoteMarks(node: Node): string {
  if (node instanceof Element && node.matches('.footnote-ref, .footnote-label'))
    return `[${node.textContent ?? ''}]`
  // A line broken in a cell stays broken in PowerPoint's cell (TBL-007).
  if (node instanceof Element && node.tagName === 'BR') return '\n'
  // A formula reads as the math it is (EXP-005), not as its source or its drawing's text.
  if (node instanceof Element && node.classList.contains('math')) return texText(texOf(node))
  if (node.nodeType === Node.TEXT_NODE) return node.textContent ?? ''
  return [...node.childNodes].map(textWithFootnoteMarks).join('')
}

const ALIGN: Record<string, Cell['align']> = { right: 'right', end: 'right', center: 'center' }
const VALIGN: Record<string, Cell['valign']> = { middle: 'middle', bottom: 'bottom' }

/** The tables of a frame as drawn, each as rows of cells (EXP-002). */
export function tablesOf(element: HTMLElement): Table[] {
  const origin = element.getBoundingClientRect()
  return [...element.querySelectorAll<HTMLTableElement>('table')]
    .filter((table) => !table.parentElement?.closest('table'))
    .map((table) => {
      const rect = table.getBoundingClientRect()
      // A caption is included in the table's rectangle but is exported as its own paragraph.
      // Place PowerPoint's native table over the rows only, so it cannot cover the caption.
      const firstRow = table.caption ? table.rows[0]?.getBoundingClientRect() : undefined
      const lastRow = table.caption
        ? table.rows[table.rows.length - 1]?.getBoundingClientRect()
        : undefined
      const own = getComputedStyle(table)
      const rule = (width: string, color: string, line: string): Rule | undefined => {
        const drawn = Number.parseFloat(width)
        const hex = hexOf(color)
        return line !== 'none' && drawn > 0 && hex ? { width: drawn, color: hex } : undefined
      }
      const last = table.rows.length - 1
      const rows = [...table.rows].map((row, r) =>
        [...row.cells].map((cell, c): Cell => {
          const style = getComputedStyle(cell)
          const top =
            (r === 0
              ? rule(own.borderTopWidth, own.borderTopColor, own.borderTopStyle)
              : undefined) ?? rule(style.borderTopWidth, style.borderTopColor, style.borderTopStyle)
          const bottom =
            (r === last
              ? rule(own.borderBottomWidth, own.borderBottomColor, own.borderBottomStyle)
              : undefined) ??
            rule(style.borderBottomWidth, style.borderBottomColor, style.borderBottomStyle)
          const left =
            (c === 0
              ? rule(own.borderLeftWidth, own.borderLeftColor, own.borderLeftStyle)
              : undefined) ??
            rule(style.borderLeftWidth, style.borderLeftColor, style.borderLeftStyle)
          const right =
            (c === row.cells.length - 1
              ? rule(own.borderRightWidth, own.borderRightColor, own.borderRightStyle)
              : undefined) ??
            rule(style.borderRightWidth, style.borderRightColor, style.borderRightStyle)
          const color = hexOf(style.color)
          // A ground given to the row, as a theme's stripe is, fills its cells (TBL-002).
          const fill = hexOf(style.backgroundColor) ?? hexOf(getComputedStyle(row).backgroundColor)
          const lang = langOf(cell)
          const align = ALIGN[style.textAlign] ?? 'left'
          const value = textWithFootnoteMarks(cell)
          const weight = weightOf(style.fontFamily, style.fontWeight)
          const face = weight.face ?? faceOf(style.fontFamily)
          const px = (value: string) => Number.parseFloat(value) || 0
          // Markdown cells trim their edges; CSV cells preserve the input exactly.
          return {
            ...(top ? { top } : {}),
            ...(bottom ? { bottom } : {}),
            ...(left ? { left } : {}),
            ...(right ? { right } : {}),
            text: table.classList.contains('koma-csv-table') ? value : value.trim(),
            bold: weight.bold || cell.tagName === 'TH',
            ...(color ? { color } : {}),
            ...(fill ? { fill } : {}),
            align,
            valign: VALIGN[style.verticalAlign],
            fontSize: Number.parseFloat(style.fontSize),
            ...(face ? { face } : {}),
            padding: {
              top: px(style.paddingTop),
              right: px(style.paddingRight),
              bottom: px(style.paddingBottom),
              left: px(style.paddingLeft),
            },
            ...(lang ? { lang } : {}),
            // Text with classes, emphasis, code, links or formulas keeps its own look, run by
            // run (LANG-011, EXP-005): a bold word in a cell is bold in PowerPoint's cell too.
            ...(cell.querySelector(INLINE_LOOKS) ? { runs: cellRuns(cell) } : {}),
          }
        }),
      )
      collapseRules(rows)
      const columns = [...(table.rows[0]?.cells ?? [])].map(
        (cell) => cell.getBoundingClientRect().width,
      )
      return {
        x: rect.left - origin.left,
        y: (firstRow?.top ?? rect.top) - origin.top,
        w: rect.width,
        h: firstRow && lastRow ? lastRow.bottom - firstRow.top : rect.height,
        columns,
        heights: [...table.rows].map((row) => row.getBoundingClientRect().height),
        rows,
      }
    })
}

/**
 * One rule on each edge two cells both rule, as a browser draws a collapsed table's borders: the
 * wider of the two, written on both, so PowerPoint draws the same line whichever cell it reads
 * (TBL-008): a header's rule over a `grid`'s thin one, say.
 */
export function collapseRules(rows: Cell[][]): void {
  const wider = (a: Rule, b: Rule) => (b.width > a.width ? b : a)
  rows.forEach((row, r) => {
    row.forEach((cell, c) => {
      const right = row[c + 1]
      if (right && cell.right && right.left) {
        const edge = wider(cell.right, right.left)
        cell.right = edge
        right.left = edge
      }
      const below = rows[r + 1]?.[c]
      if (below && cell.bottom && below.top) {
        const edge = wider(cell.bottom, below.top)
        cell.bottom = edge
        below.top = edge
      }
    })
  })
}

/** What in a cell is drawn with a look of its own, so the cell goes as runs. */
const INLINE_LOOKS = '.koma-span, strong, b, em, i, u, code, a[href], .math, .footnote-ref'

/** A cell's runs, its edges trimmed as its text is. */
function cellRuns(cell: HTMLTableCellElement): Run[] {
  const runs = runsOf(cell, {}).filter((run) => run.text !== '')
  const first = runs[0]
  if (first) first.text = first.text.trimStart()
  const last = runs.at(-1)
  if (last) last.text = last.text.trimEnd()
  return runs.filter((run) => run.text !== '')
}

/** The pictures of a frame that stand between its paragraphs: display formulas and diagrams. */
export const picturesOf = (element: HTMLElement) =>
  partsOf(element).filter((part) => part.matches(PICTURE))

/**
 * A paragraph for each paragraph, item, heading, code block or row, with
 * each inline formula as the math it reads as (EXP-005), and the space drawn above it. A picture
 * is not text: the space it takes is space before the next one.
 */
export function paragraphsOf(element: HTMLElement): Paragraph[] {
  let above = element.getBoundingClientRect().top
  const paragraphs = partsOf(element)
    .filter((part) => !part.matches(PICTURE))
    .map((part) => ({ part, runs: runsOf(part, lookOf(part)) }))
    .filter(({ runs }) => runs.some((run) => run.text.trim() !== ''))
    .map(({ part, runs }): { part: HTMLElement; paragraph: Paragraph } => {
      const color = hexOf(getComputedStyle(part).color)
      if (color) for (const run of runs) run.color ??= color
      const style = getComputedStyle(part)
      const rect = part.getBoundingClientRect()
      const spaceBefore = Math.max(0, rect.top - above)
      above = rect.bottom
      const item = part.closest('li')
      // The item's marker as drawn: a list without bullets (`list-style-type: none`) is drawn so
      // in PowerPoint too, and a list given a symbol or a counter by its element follows it.
      const marker = item ? getComputedStyle(item).listStyleType : 'none'
      const list = marker === 'none' ? undefined : COUNTED.test(marker) ? 'number' : 'bullet'
      const lineHeight = Number.parseFloat(style.lineHeight)
      const face = faceOf(style.fontFamily)
      const align =
        style.textAlign === 'center' || style.textAlign === 'justify'
          ? style.textAlign
          : style.textAlign === 'right' || style.textAlign === 'end'
            ? 'right'
            : undefined
      const description = part.tagName === 'DD' ? part.closest('dl') : null
      return {
        part,
        paragraph: {
          ...(face ? { face } : {}),
          ...(align ? { align } : {}),
          runs: description ? [{ text: '\t' }, ...runs] : runs,
          fontSize: Number.parseFloat(style.fontSize),
          spaceBefore,
          ...(Number.isNaN(lineHeight) ? {} : { lineHeight }),
          list,
          ...(list === 'bullet' ? bulletOf(marker) : list ? { bullet: marker } : {}),
          level: item ? ancestors(item, 'li') - 1 : 0,
          ...(item && list ? { indent: rect.left - outermostList(item, element).left } : {}),
          ...(description ? { hang: rect.left - description.getBoundingClientRect().left } : {}),
        },
      }
    })
    .reduce<{ part: HTMLElement; paragraph: Paragraph }[]>((kept, entry) => {
      // A description drawn beside its term goes on the term's line, after a tab (LANG-030).
      const before = kept.at(-1)
      if (
        before?.part.tagName === 'DT' &&
        entry.part.tagName === 'DD' &&
        entry.part.previousElementSibling === before.part &&
        Math.abs(entry.part.getBoundingClientRect().top - before.part.getBoundingClientRect().top) <
          2
      ) {
        before.paragraph = {
          ...entry.paragraph,
          runs: [...before.paragraph.runs, ...entry.paragraph.runs],
          spaceBefore: before.paragraph.spaceBefore,
        }
        before.part = entry.part
        return kept
      }
      kept.push(entry)
      return kept
    }, [])
    .map(({ paragraph }) => paragraph)
  // The box's marker is text before its first paragraph, as it is drawn (THM-008), unless it
  // has a column of its own, where it is a text of its own (`BoxLook.marker`).
  const marker = element.matches(MARKER_COLUMN) ? undefined : markerOf(element)
  const first = paragraphs[0]
  if (marker && first)
    first.runs.unshift({
      text: `${marker} `,
      ...(first.runs[0]?.color ? { color: first.runs[0].color } : {}),
    })
  return paragraphs
}

/** A counter style that numbers its items, as PowerPoint's numbered list does. */
const COUNTED =
  /^(?:decimal|decimal-leading-zero|(?:lower|upper)-(?:alpha|latin|roman|greek)|cjk-decimal)$/

/** A `list-style-type` symbol such as `"✔ "`, as the character PowerPoint draws for the bullet. */
function bulletOf(type: string): { bullet?: string } {
  const symbol = /^"(.*)"$/su.exec(type.trim())?.[1]?.trim()
  return symbol ? { bullet: symbol } : {}
}

/** A block's line through is drawn over its text, even when a child has no decoration of its own. */
function struckByBox(element: Element | null) {
  for (let at = element; at && !at.matches('.slide'); at = at.parentElement) {
    if (!at.classList.contains('koma')) continue
    if (getComputedStyle(at).textDecorationLine.split(/\s+/).includes('line-through')) return true
  }
  return false
}

const lookOf = (part: HTMLElement) => ({
  ...(struckByBox(part.parentElement) ? { strike: true } : {}),
  bold: HEADINGS.has(part.tagName) || part.matches(KOMA_HEADING),
  code: part.tagName === 'PRE',
})

/** The TeX a formula was drawn from. */
export const texOf = (math: Element) => {
  const source = math.matches('[data-math-tex]') ? math : math.querySelector('[data-math-tex]')
  if (source) return mathSource(source)
  return math.querySelector('annotation[encoding="application/x-tex"]')?.textContent ?? ''
}

/** The edge of the list `item` is in, or of the list that holds that one, inside `frame`. */
function outermostList(item: Element, frame: Element): DOMRect {
  let list = item.parentElement as Element
  for (
    let at = list.parentElement?.closest('ul, ol');
    at && frame.contains(at);
    at = at.parentElement?.closest('ul, ol')
  )
    list = at
  return list.getBoundingClientRect()
}

const ancestors = (element: Element, selector: string) => {
  let count = 0
  for (let at: Element | null = element; at; at = at.parentElement?.closest(selector) ?? null)
    count++
  return count
}

/** Where PowerPoint expects a region with a language, the one it is most often written in. */
const REGIONS: Readonly<Record<string, string>> = {
  en: 'en-US',
  ja: 'ja-JP',
  ko: 'ko-KR',
  zh: 'zh-CN',
}

/**
 * The language `element` is drawn in, as PowerPoint names languages, when its slide says one.
 * The app's own language, on the page around the slide, is not the deck's.
 */
function langOf(element: Element): string | undefined {
  const lang = element.closest('.slide[lang], .slide [lang]')?.getAttribute('lang')?.trim()
  if (!lang) return undefined
  return lang.includes('-') ? lang : (REGIONS[lang.toLowerCase()] ?? lang)
}

/**
 * Where a link leads, when PowerPoint can open it: a web page or a mail address. A link within
 * the deck, or to a file beside it, has nowhere to go from a PowerPoint file.
 */
function linkOf(node: Element): Run['link'] {
  const url = node.getAttribute('href')?.trim()
  if (!url || !/^(https?:\/\/|mailto:)/i.test(url)) return undefined
  const tooltip = node.getAttribute('title')?.trim()
  return { url, ...(tooltip ? { tooltip } : {}) }
}

/** The text of `node`, cut where its look changes: bold, italic, code or a link. */
function runsOf(node: Node, look: Omit<Run, 'text'>): Run[] {
  if (node.nodeType === Node.TEXT_NODE) {
    // Detached text, when supplied, keeps its parent's inherited look.
    const drawn = node.parentElement?.isConnected ? node.parentElement : undefined
    const style = drawn ? getComputedStyle(drawn) : undefined
    const color = style ? hexOf(style.color) : look.color
    // Medium is a face of its own in PowerPoint; Regular and Bold keep the block's face (THM-015).
    const weight =
      style && numericFontWeight(style.fontWeight) !== undefined
        ? weightOf(style.fontFamily, style.fontWeight)
        : undefined
    const writtenStyle = drawn?.closest<HTMLElement>('.koma-span[style]')?.style
    const inlineSize =
      style && writtenStyle?.fontSize ? Number.parseFloat(style.fontSize) : undefined
    // A zero-sized character is invisible in the browser; a zero run size falls back in PPTX.
    if (inlineSize === 0) return []
    const inlineFace =
      style && writtenStyle?.fontFamily && !look.code
        ? (weight?.face ?? faceOf(style.fontFamily))
        : undefined
    return [
      {
        text: node.textContent ?? '',
        ...look,
        ...(color ? { color } : {}),
        ...(weight ? { bold: weight.bold } : {}),
        ...(weight?.face && !look.code && !look.face ? { face: weight.face } : {}),
        ...(inlineFace ? { face: inlineFace } : {}),
        ...(inlineSize && Number.isFinite(inlineSize) && inlineSize > 0
          ? { fontSize: inlineSize }
          : {}),
        ...(style ? { italic: /^(italic|oblique)/.test(style.fontStyle) } : {}),
      },
    ]
  }
  if (!(node instanceof Element)) return []
  if (node.tagName === 'BR') return [{ text: '\n', ...look }]
  const tag = node.tagName
  // Emphasis is italic in every language (LANG-011). Strong importance keeps its own weight.
  const drawn = node.isConnected ? getComputedStyle(node) : undefined
  const emphasis = tag === 'EM' || tag === 'I'
  const lang = drawn && langOf(node)
  const classSpan = node.classList.contains('koma-span')
  const baseline = classSpan ? drawn?.verticalAlign : undefined
  const marker = drawn ? markerBandColor(node, drawn.backgroundImage) : undefined
  const ground = marker ?? (classSpan && drawn ? hexOf(drawn.backgroundColor) : undefined)
  const link = tag === 'A' ? linkOf(node) : undefined
  const next = {
    ...look,
    ...(lang ? { lang } : {}),
    ...(tag === 'STRONG' || tag === 'B' ? { bold: true } : {}),
    ...(emphasis && (!drawn || drawn.fontStyle === 'italic') ? { italic: true } : {}),
    ...(emphasis && drawn && weightOf(drawn.fontFamily, drawn.fontWeight).bold
      ? { bold: true }
      : {}),
    ...((drawn ? drawn.textDecorationLine.split(/\s+/).includes('underline') : tag === 'U')
      ? { underline: true }
      : {}),
    // A line through is drawn on the struck element and over everything inside it, though its
    // children's own decoration is none, so it is carried down as the rest of the look is.
    ...((
      drawn
        ? drawn.textDecorationLine.split(/\s+/).includes('line-through')
        : tag === 'DEL' || tag === 'S'
    )
      ? { strike: true }
      : {}),
    ...(tag === 'CODE' ? { code: true } : {}),
    ...(ground ? { highlight: ground } : {}),
    ...(baseline === 'super' ? { superscript: true, subscript: false } : {}),
    ...(baseline === 'sub' ? { superscript: false, subscript: true } : {}),
    ...(link ? { link } : {}),
  }
  if (node.matches('.footnote-ref, .footnote-label')) {
    const color = drawn ? hexOf(drawn.color) : undefined
    return [
      {
        ...next,
        text: `[${node.textContent ?? ''}]`,
        ...(node.classList.contains('footnote-ref') ? { superscript: true, subscript: false } : {}),
        ...(color ? { color } : {}),
      },
    ]
  }
  // Read the connected nodes' look and inherited language. Only the formula becomes text;
  // walking KaTeX's children would duplicate its accessibility and visible representations.
  if (node.classList.contains('math')) {
    const tex = texOf(node)
    const color = drawn ? hexOf(drawn.color) : undefined
    return [
      {
        ...next,
        text: node.classList.contains('math-display') ? `$$${tex}$$` : texText(tex),
        ...(color ? { color } : {}),
        ...(texTextLoses(tex) ? { plain: true as const } : {}),
      },
    ]
  }
  return [...node.childNodes]
    .filter((child) => !(child instanceof Element && child.matches(VALUE)))
    .flatMap((child) => runsOf(child, next))
}
