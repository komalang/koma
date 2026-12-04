/**
 * Koma text as tagged ranges, for colouring it (LANG-018): every piece of structure the reader
 * reads, and the content between, as body text, code or math. The tags come from the same line
 * scan and tag reader as the tree, so what is coloured as a koma is what is read as one. The
 * tags say what a piece is, never how it looks: the theme picks the colours.
 */

import { payloadMargins } from './ast/payload'
import { type CssRole, type TeXRole, texSpans } from './ast/source-roles'
import { memoSpans, noteSpans } from './format/highlight-blocks'
import { type StandardSpan, settingSpans } from './format/highlight-standard'
import { type Line, scanLines } from './parser/lines'
import { type InlineSpan, parseBlocks } from './parser/markdown/markdown'
import { SELECTOR, SELECTOR_PART, type Tag, textValue } from './parser/tag'
import { isValueList, readValueList, type ValueListItem } from './parser/value-kinds'

export type SyntaxTag =
  | TeXRole
  | CssRole
  | 'setting-key'
  | 'setting-value'
  | 'setting-string'
  | 'setting-number'
  | 'setting-bool'
  | 'setting-null'
  /** An `===` around the deck's settings (LANG-002). */
  | 'front-rule'
  /** A column-zero page boundary (LANG-003). */
  | 'page-break'
  /** A `"""` opening or closing presenter notes (LANG-004). */
  | 'notes-rule'
  | 'memo-rule'
  /** A koma's `[` and `]`. */
  | 'bracket'
  | 'name'
  | 'id'
  | 'class'
  | 'attr-name'
  | 'attr-number'
  | 'attr-string'
  /** `:` between a tag and its content or a setting and its value, `=` in an attribute. */
  | 'separator'
  /** A hidden `;` line (LANG-003). */
  | 'comment'
  /** Presenter-only prose, kept separate from audience text and comments (LANG-004). */
  | 'notes'
  | 'notes-direction'
  | 'notes-direction-mark'
  | 'notes-aside'
  /** A memo's `:::` marks and its text, which no output shows (LANG-048). */
  | 'memo'
  | 'text'
  | 'code'
  | 'code-block'
  | 'math'
  /** Inside the text, as the reader reads it (LANG-018): a heading's words, emphasis, a link. */
  | 'heading'
  | 'strong'
  | 'em'
  | 'strike'
  | 'highlight'
  | 'link'
  | 'image'
  | 'url'
  /** Text with classes, `[text]{.chip}` (LANG-011): its brackets, classes and attributes have their own tags. */
  | 'span'
  /** A mark that makes one of those, or a line's kind: `**`, `[`, `](`, `#`, `-`, `>`, `|`. */
  | 'mark'

export interface Token {
  from: number
  to: number
  tag: SyntaxTag
}

/**
 * Tags every piece in order without overlaps; blank space has no tag.
 * The optional observer counts content-cache hits within this call.
 */
export function tokenize(
  src: string,
  lines: readonly Line[] = scanLines(src).lines,
  observeContentCache?: (hit: boolean) => void,
): Token[] {
  const out: Token[] = []
  const margins = payloadMargins(lines)
  // A complete contiguous content run is parsed independently of its file offset.
  // Reuse relative tokens only during this call; edits never reuse old content.
  const contentTokens = new Map<string, Token[]>()
  const add = (from: number, to: number, tag: SyntaxTag) => {
    if (to > from) out.push({ from, to, tag })
  }
  /** A standalone formula, with TeX roles between the plain math spans. */
  const math = (from: number, to: number) => {
    let position = from
    for (const span of texSpans(src.slice(from, to))) {
      add(position, from + span.from, 'math')
      add(from + span.from, from + span.to, span.kind)
      position = from + span.to
    }
    add(position, to, 'math')
  }
  /**
   * Content: lines of text read as the reader reads them, a box's lines together, with the
   * marks it finds at their heads and inside them (LANG-011, LANG-018). Those can nest, so each
   * character takes the innermost one, and the runs of one tag become one token.
   */
  const content = (run: readonly { from: number; to: number }[]) => {
    const start = run[0]?.from ?? 0
    const end = run.at(-1)?.to ?? start
    const raw = src.slice(start, end)
    const prefixes = run.map((r) => margins.get(r.from) ?? 0)
    const shifted = prefixes.some(Boolean)
    const key = shifted ? `${prefixes.join(',')}\0${raw}` : raw
    const ranges = run.map((r, index) => ({ from: r.from + (prefixes[index] ?? 0), to: r.to }))
    const texts = ranges.map((r) => src.slice(r.from, r.to))
    const contiguous = run.every((r, i) => i === 0 || r.from === (run[i - 1]?.to ?? 0) + 1)
    const cached = contiguous ? contentTokens.get(key) : undefined
    observeContentCache?.(cached !== undefined)
    if (cached) {
      for (const token of cached) add(token.from + start, token.to + start, token.tag)
      return
    }
    const outputStart = out.length
    const spans: InlineSpan[] = []
    parseBlocks(
      texts,
      ranges.map((r) => r.from),
      spans,
    )
    // The reader's own spans, outermost first: what is coloured as one is what is read as one.
    // Footnote marks are read for rendering but keep the text colour here.
    // A triple mark reads as strong and emphasis over one range; one tag shows strong.
    const strong = new Set<string>()
    for (const s of spans) if (s.kind === 'strong') strong.add(`${s.from}:${s.to}`)
    const embedded: StandardSpan<SyntaxTag>[] = []
    for (const { from, to, kind } of spans) {
      if (kind === 'footnote' || (kind === 'em' && strong.has([from, to].join(':')))) continue
      embedded.push({ from, to, kind })
      if (kind === 'math')
        for (const role of texSpans(src.slice(from, to)))
          embedded.push({ from: from + role.from, to: from + role.to, kind: role.kind })
    }
    for (const r of run) paint(r.from, r.to, embedded)
    if (contiguous)
      contentTokens.set(
        key,
        out.slice(outputStart).map((token) => ({
          ...token,
          from: token.from - start,
          to: token.to - start,
        })),
      )
  }
  /** Tags a line's characters from the spans that fall in it, outermost first. */
  const paint = (
    from: number,
    to: number,
    spans: readonly { from: number; to: number; kind: SyntaxTag }[],
  ) => {
    const text = src.slice(from, to)
    const lead = text.length - text.trimStart().length
    const end = from + text.trimEnd().length
    const tags = new Array<SyntaxTag>(end - from).fill('text')
    for (const s of spans)
      if (s.to > from && s.from < end)
        tags.fill(s.kind, Math.max(0, s.from - from), Math.min(end, s.to) - from)
    let at = from + lead
    for (let i = lead + 1; i <= tags.length; i++)
      if (i === tags.length || tags[i] !== tags[i - 1]) {
        add(at, from + i, tags[i - 1] ?? 'text')
        at = from + i
      }
  }
  /** A tag's words, written from `at` (LANG-004). */
  const writeTag = (h: Tag, at: number) => {
    h.tokens.forEach((tok, k) => {
      const from = at + tok.at
      if (k === 0) {
        const sel = SELECTOR.exec(tok.t)
        const name = sel?.[1]?.length ?? 0
        const id = sel?.[2]?.length ?? 0
        add(from, from + name, 'name')
        add(from + name, from + name + id, 'id')
        let c = from + name + id
        for (const cls of (sel?.[3] ?? '').split('.').slice(1)) {
          add(c, c + cls.length + 1, 'class')
          c += cls.length + 1
        }
      } else if (SELECTOR_PART.test(tok.t)) {
        add(from, from + tok.t.length, tok.t.startsWith('#') ? 'id' : 'class')
      } else attr(tok.t, from)
    })
  }
  /** `key=value` as name, separator and value; a bare word is not tag grammar (LANG-004). */
  const attr = (t: string, from: number) => {
    const eq = t.indexOf('=')
    if (eq <= 0) return
    add(from, from + eq, 'attr-name')
    add(from + eq, from + eq + 1, 'separator')
    const raw = t.slice(eq + 1)
    const list = isValueList(raw) ? readValueList(raw) : undefined
    if (list && 'items' in list) {
      listSpans(list.items, raw, from + eq + 1)
      return
    }
    const value = textValue(t.slice(0, eq), raw)
    add(
      from + eq + 1,
      from + t.length,
      value.type === 'number' || value.type === 'length' ? 'attr-number' : 'attr-string',
    )
  }

  /**
   * A list's parentheses and commas as separators and each item as the value it is (LANG-037),
   * with what lies between them, as `raw` has it from `from`.
   */
  const listSpans = (items: readonly ValueListItem[], raw: string, from: number) => {
    let at = 0
    const marks = (to: number) => {
      for (let i = at; i < to; i++)
        if (/[(),]/.test(raw[i] ?? '')) add(from + i, from + i + 1, 'separator')
    }
    const walk = (list: readonly ValueListItem[]) => {
      for (const item of list) {
        marks(item.at)
        at = item.at
        if (item.items) {
          walk(item.items)
          continue
        }
        const end = item.at + item.value.length
        const numeric =
          item.kind === 'number' || item.kind === 'percentage' || item.kind === 'dimension'
        add(from + item.at, from + end, numeric ? 'attr-number' : 'attr-string')
        at = end
      }
    }
    walk(items)
    marks(raw.length)
  }

  // Only a complete settings region admitted by the canonical scanner reaches YAML.
  const settings = new Map<number, Token[]>()
  const covered = new Set<number>()
  let first = 0
  for (const [index, line] of lines.entries()) {
    if (line.kind === 'page' || (line.kind === 'front' && line.edge === 'open')) first = index + 1
    else if (line.kind === 'front' && line.edge === 'close') {
      const group = lines.slice(first, index)
      const start = group[0]?.from
      if (start !== undefined) {
        // Most page headers contain only simple plain string values such as
        // `layout: content` and `id: page-1`. Their YAML roles are unambiguous;
        // avoid constructing a YAML CST once per page. Everything else still
        // uses the standard YAML parser, including booleans, comments and flow.
        const simple = group.every((item) => {
          if (item.kind !== 'setting') return false
          const value = item.text.slice(item.valueAt).trimEnd()
          return /^[A-Za-z_][A-Za-z0-9_-]*$/.test(value) && !/^(?:true|false|null)$/i.test(value)
        })
        if (simple) {
          for (const item of group) {
            if (item.kind !== 'setting') continue
            const key = item.from + item.key.length
            const end = item.from + item.text.trimEnd().length
            covered.add(item.from)
            settings.set(item.from, [
              { from: item.from, to: key, tag: 'setting-key' },
              { from: key, to: key + 1, tag: 'separator' },
              { from: item.from + item.valueAt, to: end, tag: 'setting-value' },
            ])
          }
          first = index + 1
          continue
        }
        const embedded = settingSpans(src.slice(start, line.from))
        for (const item of group) {
          covered.add(item.from)
          settings.set(
            item.from,
            item.kind === 'comment'
              ? [{ from: item.from, to: item.to, tag: 'comment' }]
              : embedded.flatMap((s) => {
                  const from = Math.max(item.from, start + s.from)
                  const to = Math.min(item.to, start + s.to)
                  return to > from ? [{ from, to, tag: s.kind }] : []
                }),
          )
        }
      }
      first = index + 1
    }
  }

  /** Text lines in a row, read together as the reader reads a box's lines. */
  let run: Line[] = []
  let held = 0
  let rawMath = false
  for (const line of lines) {
    const { from, to, text } = line
    if (covered.has(from)) {
      if (run.length) content(run)
      run = []
      out.push(...(settings.get(from) ?? []))
      continue
    }
    if (line.kind === 'attribute-line') continue
    if (line.kind === 'text' || (line.kind === 'fenced' && line.fence === 'code')) {
      run.push(line)
      continue
    }
    // A block held for its opener's missing `:` (LANG-006) is not drawn: its brackets, and the
    // komas inside it, are text like any bracket line that stays text.
    if (line.kind === 'page') held = 0
    if (held > 0 || (line.kind === 'open' && line.missing)) {
      if (line.kind === 'open') held++
      else if (line.kind === 'close') held--
      if (line.kind === 'open' || line.kind === 'close' || line.kind === 'one') {
        run.push(line)
        continue
      }
    }
    if (line.kind === 'close' && line.inline && !line.closesAttributeLine)
      run.push({ ...line, to: line.bracket })
    if (run.length) content(run)
    run = []
    switch (line.kind) {
      case 'blocked':
        add(from, to, 'code-block')
        break
      case 'notes':
        for (const span of noteSpans(src, line)) add(span.from, span.to, span.tag)
        break
      case 'memo':
        for (const span of memoSpans(text, from, to, line.edge)) add(span.from, span.to, span.tag)
        break
      case 'setting': {
        const key = from + line.key.length
        add(from, key, 'setting-key')
        add(key, key + 1, 'separator')
        // The value as written: its quotes and a comment after it are part of it here.
        const end = from + text.trimEnd().length
        if (from + line.valueAt < end) add(from + line.valueAt, end, 'setting-value')
        break
      }
      case 'setting-other':
        add(from, from + text.trimEnd().length, 'text')
        break
      case 'front':
      case 'page': {
        const marker = /^(?:\ufeff)?(?:[+]{3,}|={3,}|-{3,})/.exec(text)
        const end = from + (marker?.[0].length ?? text.length)
        add(from, end, line.kind === 'page' ? 'page-break' : 'front-rule')
        if (text.slice(end - from).trim()) add(end, to, 'comment')
        break
      }
      case 'one':
        add(line.bracket, line.bracket + 1, 'bracket')
        writeTag(line.tag, line.bracket + 1)
        if (line.tag.colon)
          add(line.bracket + line.tag.contentAt, line.bracket + line.tag.contentAt + 1, 'separator')
        if (line.tag.name === 'math') math(line.content.from, line.content.to)
        else content([line.content])
        add(line.close, line.close + 1, 'bracket')
        break
      case 'open':
        add(line.bracket, line.bracket + 1, 'bracket')
        writeTag(line.tag, line.bracket + 1)
        if (line.tag.colon)
          add(line.bracket + line.tag.contentAt, line.bracket + line.tag.contentAt + 1, 'separator')
        rawMath = line.tag.name === 'math'
        if (line.content && line.content.to > line.content.from) {
          if (rawMath) math(line.content.from, line.content.to)
          else run.push({ ...line, from: line.content.from, to: line.content.to })
        }
        break
      case 'literal':
        if (rawMath) math(from, to)
        break
      case 'close':
        rawMath = false
        add(line.bracket, line.bracket + 1, 'bracket')
        break
      case 'comment':
        add(from, to, 'comment')
        break
      case 'fenced':
        if (line.fence === 'math') math(from, to)
        else add(from, to, line.fence)
        break
    }
  }
  if (run.length) content(run)
  return out
}
