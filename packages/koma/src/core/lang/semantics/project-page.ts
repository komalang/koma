/**
 * One page read from the Koma AST alone (LANG-002 to LANG-013): its komas and their content,
 * nothing resolved. A page is projected from its own part of the tree and the context it is
 * given, and changes nothing outside what it returns, so it can be projected on its own.
 */

import { payloadMargin } from '../ast/payload'
import type { ProjectedLine, ProjectPart, ProjectVisitor } from '../ast/scan'
import type { AstPage } from '../ast/tree'
import type { Finding } from '../core'
import { type Line, missingColon } from '../parser/lines'
import type { Underscores } from '../parser/markdown/markdown'
import { rootSignMaths, rootSigns } from '../parser/root-sign'
import { joinedSelector, SLOT_NAMES, type Tag } from '../parser/tag'
import type { YamlBlock, YamlSource } from '../parser/yaml-blocks'
import { isNode, type Node, node, nodes, type Source, str, text, word } from '../tree'
import { checkCharts } from './charts/chart'
import { isMotionSetting, readMotionSetting } from './elements/motion'
import { checkShapes } from './elements/shape'
import { checkFigures } from './figure-checks'
import { notesNode, pageMemo } from './pages/kept-blocks'
import type { LogoLines } from './pages/logo'
import { readPageStyle } from './pages/page-border'
import {
  checkCrops,
  checkTables,
  deepHeadings,
  emptyDefinition,
  lineLabels,
  notesTime,
  reservedInline,
} from './pages/page-checks'
import { readClock } from './pages/talk-time'
import { type Box, boxFor, build, inside, markGroups, OUTSIDE, type Within } from './project-box'
import {
  BOOLEAN,
  blockedLine,
  DECK_KEYS,
  logoValue,
  OUT_OF_SCOPE,
  PAGE_KEYS,
  type PartFindings,
  type ProjectedSetting,
  partFindings,
  readSettings,
  reservedDelimiter,
  sayInto,
} from './project-common'

interface Page {
  node: Node
  body: Box | null
  /** How many of the page's own komas come before the body's first text, in reading order. */
  bodyAt?: number
  /** The run of bare text being read, the box it is (LANG-008), and its last line so far. */
  raw?: { box: Box; last: number }
  /**
   * Set from a would-be element that never closes (an unclosed opener): the rest of the page's
   * bare text is its content, still unwritten, and forms no box (LANG-008).
   */
  unclosed?: boolean
  boxes: Box[]
  slots: Set<string>
  /** The page as the Koma AST reads it. */
  authored: AstPage
  /** The keys its settings block has set, so a second one is said (LANG-020). */
  settings: Set<string>
}

/** What a page is projected with: all it needs from the rest of the deck. */
export interface PageContext {
  /** Whether it is the deck's first page, where deck settings written in `---` get a hint. */
  first: boolean
  underscores: Underscores
  /** Decodes one of its complete settings blocks. */
  decode: (source: YamlSource) => YamlBlock
}

/** A line that is only a bracketed name, kept to be said when a theme knows the name (LANG-006). */
export interface NameLine {
  name: string
  line: number
  detail: string
}

/**
 * What a page finds, by kind: the deck says each kind for every page in turn, after what the
 * lines say, with its own findings between some of them.
 */
interface PageFindings extends PartFindings {
  notesTime: Finding[]
  labels: Finding[]
  tables: Finding[]
  crops: Finding[]
  inline: Finding[]
  colons: Finding[]
}

export interface PageProjection {
  /** The page, its komas in the order they stack. */
  node: Node
  findings: PageFindings
  /** Where its own logo settings are written. */
  logo: LogoLines | undefined
  names: readonly NameLine[]
  /** How many authored lines it holds. */
  lines: number
  /** Where it writes what only slides use, `skip` and `duration`, by setting (PAGE-003). */
  slideSettings: { line: number; key: string }[]
}

export function projectPage(src: string, part: ProjectPart, context: PageContext): PageProjection {
  const authored = part.page
  if (!authored) throw Error('Koma AST page part without its page')
  const found = partFindings()
  const findings = found.walk
  const say = sayInto(findings)
  const names: NameLine[] = []
  /** Lines written as a lone `:`, said once the page is read. */
  const colons: Line[] = []
  /** The page's complete settings blocks, decoded. */
  const blocks: YamlBlock[] = []
  let logo: LogoLines | undefined
  let lines = 0
  const slideSettings: { line: number; key: string }[] = []
  let page: Page | null = null
  const takeLogo = (holder: Node, key: string, value: string, at: number) => {
    holder.attrs.push([key, str(value)])
    logo ??= {}
    logo[key === 'logo' ? 'logo' : 'alt'] = at
  }
  /** The line being projected, as the Koma AST holds it. */
  let here: ProjectedLine | undefined
  const current = () => {
    if (!here) throw Error('No Koma AST line')
    return here
  }
  // The Koma AST decides which element encloses each line; each opened element is kept here.
  const opened = new Map<number, Within>()
  const within = (): Within => {
    const element = current().enclosing
    if (element === undefined) return OUTSIDE
    const written = opened.get(element)
    if (!written) throw Error('Missing enclosing Koma AST element')
    return written
  }
  const authoredSource = () => {
    const source = current().element
    if (!source) throw Error('Missing Koma AST element')
    return source
  }
  /** The page starts where the Koma AST starts it: on its `+++` line, or where its content does. */
  const open = (i: number) => {
    const n = node('container', [['role', word('page')]])
    n.line = i + 1
    const from = authored.position.start.offset
    // The body starts after the `+++` line and the page's settings; the Koma AST ends it with the
    // line feed before the next page, which the page's source range leaves out.
    const end = authored.position.end.offset
    const to = end < src.length ? Math.max(authored.body.start.offset, end - 1) : src.length
    n.src = {
      kind: 'page',
      form: 'open',
      from,
      to,
      head: authored.boundary
        ? { from: from + 3, to: authored.boundary.end.offset }
        : { from, to: from },
      body: { from: authored.body.start.offset, to },
    }
    page = { node: n, authored, body: null, boxes: [], slots: new Set(), settings: new Set() }
  }
  /** The page what is written now belongs to. */
  const pageNow = (): Page => {
    if (!page) throw Error('Koma AST content outside a page')
    return page
  }
  const bodyOf = (p: Page): Box => {
    if (!p.body) {
      // The page itself holds what is written under it without x or y (LANG-008): a parent
      // that is never written in source, so it is no body and no theme rule for body applies.
      const n = node('container', [
        ['name', word('page')],
        ['role', word('flow')],
      ])
      p.body = { node: n, items: [] }
    }
    return p.body
  }
  /** Flowing page-level tags and runs of bare text keep their reading order in the page's flow. */
  const bodyStarts = (p: Page) => {
    p.bodyAt ??= p.boxes.length
  }
  /** A group with nothing written in it is said (LANG-027). */
  const emptyGroup = (box: Box) => {
    const at = box.node.src
    if (!at) return
    findings.push({
      level: 'warning',
      code: 'empty-group',
      ...(box.node.line === undefined ? {} : { line: box.node.line }),
      range: { from: at.from, to: at.to },
    })
  }
  /** Something is written in the innermost enclosing group, if there is one. */
  const writtenInGroup = (where: Within) => {
    if (where.box?.group) where.box.group.written = true
  }
  /** The body text the Koma AST holds on the line being projected. */
  const writtenHere = () => {
    const written = current().written
    if (!written) throw Error('Missing Koma AST text')
    return written
  }
  const addLine = (p: Page, i: number) => {
    const { value: text, position } = writtenHere()
    const from = position.start.offset
    const where = within()
    const margin = payloadMargin(text, where.depth)
    addText(p, i, text.slice(margin), from + margin, where)
  }
  const addText = (p: Page, i: number, text: string, start: number, where: Within) => {
    if (text.trim()) writtenInGroup(where)
    let box = where.holder
    if (!box) {
      // A run of bare text is a box written without brackets or a place (LANG-008): it takes its
      // turn in the page's flow where it is written. Blank lines and comments inside the run keep
      // it one box; an element ends it.
      if (p.raw?.last !== i - 1) {
        if (!text.trim()) return
        const n = node('container')
        n.generated = 'unplaced-text'
        n.line = i + 1
        markGroups(n, where)
        box = { node: n, items: [] }
        bodyStarts(p)
        bodyOf(p).items.push({ box })
        p.raw = { box, last: i }
      } else {
        box = p.raw.box
        p.raw.last = i
      }
    }
    const last = box.items.at(-1)
    if (last && 'lines' in last) {
      last.lines.push(text)
      last.starts.push(start)
    } else box.items.push({ lines: [text], starts: [start] })
  }

  /** A bare word in a tag has no meaning (LANG-004): the source keeps it and each one is said. */
  const sayWords = (h: Tag, bracket: number, at: number) => {
    for (const w of h.bareWords) {
      const from = bracket + 1 + w.at,
        to = from + w.t.length
      findings.push({
        level: 'warning',
        code: 'bare-word',
        line: at,
        detail: w.t,
        range: { from, to },
      })
    }
  }
  /**
   * A tag whose first word joins its name, `#id` and classes (`[box #id .card:`) is no longer read
   * (retired in 0.2, LANG-004): the element is held whole, with what it holds, and not drawn; the
   * fix writes the standard form, a space before each `#id` and class.
   */
  const heldJoined = (h: Tag, line: { bracket: number; from: number }, to: number, at: number) => {
    const first = h.tokens[0]
    const parts = first && joinedSelector(first.t)
    if (!first || !parts) return false
    const from = line.bracket + 1 + first.at
    findings.push({
      level: 'error',
      code: 'joined-tag',
      line: at,
      detail: first.t,
      range: { from: line.from, to },
      fix: { from, to: from + first.t.length, insert: parts.join(' ') },
    })
    return true
  }
  /** Puts a box in the open box, or on the page: free when it has x or y, else in the page's flow (LANG-008). */
  const place = (p: Page, box: Box, h: Tag, at: number, where: Within) => {
    writtenInGroup(where)
    // A group is not placed: what it holds is placed as if it were not written (LANG-027).
    if (box.group) return
    markGroups(box.node, where)
    const parent = where.holder
    const name = text(box.node, 'name') ?? 'box'
    const explicitSlot = text(box.node, 'slot')
    const slot = explicitSlot ?? (SLOT_NAMES.has(name) ? name : undefined)
    // One bracket is one box: a second use of a slot is kept apart and reported (LANG-007).
    if (!parent && slot) {
      if (p.slots.has(slot)) say('warning', 'duplicate-slot', at, slot)
      p.slots.add(slot)
    }
    if (parent) {
      if (h.attrs.some(([key]) => key === 'slot'))
        say('warning', 'slot-not-in-layout', at, 'nested element has no page slot')
      parent.items.push({ box })
    } else if (
      name === 'line' ||
      slot ||
      h.attrs.some(([k]) => k === 'x' || k === 'y' || k === 'slot')
    )
      p.boxes.push(box)
    else {
      bodyStarts(p)
      bodyOf(p).items.push({ box })
    }
  }

  /** Projects one line of the page; settings blocks and notes come whole. */
  const project = (line: Line) => {
    const i = line.index
    const at = i + 1
    // A root sign typed in text is drawn as the character, without the line over what it takes.
    const typed =
      line.kind === 'text'
        ? { from: line.from, to: line.to }
        : line.kind === 'one'
          ? line.content
          : undefined
    if (typed)
      for (const sign of rootSigns(src.slice(typed.from, typed.to)))
        findings.push({
          level: 'warning',
          code: 'root-outside-math',
          line: at,
          detail: sign.taken,
          range: { from: typed.from + sign.from, to: typed.from + sign.to },
          fix: {
            from: typed.from + sign.from,
            to: typed.from + sign.to,
            insert: rootSignMaths(sign),
          },
        })
    switch (line.kind) {
      case 'blocked':
        blockedLine(line, findings)
        break
      // Notes and memos are read whole (`kept-blocks.ts`).
      case 'notes':
      case 'memo':
        throw Error('Koma AST notes or memo line outside its block')
      // A complete settings block is read whole (`readSettings`); there are no others.
      case 'setting':
      case 'setting-other':
        throw Error('Koma AST setting outside its block')
      case 'blank':
      case 'comment': {
        // A blank line or a comment inside a run of bare text keeps the run one box (LANG-008);
        // the blank line separates its paragraphs as in Markdown.
        const run = (page as Page | null)?.raw
        if (within().holder || !run || run.last !== i - 1) break
        run.last = i
        if (line.kind === 'blank') {
          const last = run.box.items.at(-1)
          if (last && 'lines' in last) {
            last.lines.push('')
            last.starts.push(writtenHere().position.start.offset)
          }
        }
        break
      }
      case 'fenced':
      case 'literal': {
        const p = pageNow()
        if (!(p.unclosed && current().enclosing === undefined)) addLine(p, i)
        break
      }
      case 'front':
      case 'page':
        break
      case 'one': {
        const p = pageNow()
        const { tag: h, content } = line
        const box = boxFor(src, h, authoredSource(), at, findings)
        const where = within()
        if (heldJoined(h, line, line.to, at)) break
        sayWords(h, line.bracket, at)
        if (box.group) {
          // A group on one line holds its text as its parent would (LANG-027).
          place(p, box, h, at, where)
          const written = src.slice(content.from, content.to)
          if (written.trim()) addText(p, i, written, content.from, inside(where, box))
          else emptyGroup(box)
          break
        }
        if (content.to > content.from)
          box.items.push({ lines: [src.slice(content.from, content.to)], starts: [content.from] })
        place(p, box, h, at, where)
        break
      }
      case 'open': {
        const p = pageNow()
        const h = line.tag
        const box = boxFor(src, h, authoredSource(), at, findings)
        const where = within()
        if (line.content && line.content.to > line.content.from)
          box.items.push({
            lines: [src.slice(line.content.from, line.content.to)],
            starts: [line.content.from],
          })
        const joined = !line.missing && heldJoined(h, line, line.tagEnd?.to ?? line.to, at)
        if (joined) {
          // Held like a tag without its `:`: what it holds is kept and not drawn.
        } else if (line.missing) {
          // Written as an element without its `:` (LANG-006): the block is held whole, with what
          // it holds, and not drawn; the fix writes the colon after the tag.
          const after = line.bracket + 1 + h.end
          findings.push({
            level: 'error',
            code: 'missing-colon',
            line: at,
            detail: line.text.trim(),
            range: { from: line.from, to: line.tagEnd?.to ?? line.to },
            fix: { from: after, to: after, insert: ':' },
          })
        } else {
          sayWords(h, line.bracket, at)
          place(p, box, h, at, where)
        }
        // Held whole without its `:`, a group holds what it holds as any held element does.
        if (line.missing || joined) delete box.group
        opened.set(i, inside(where, box))
        break
      }
      case 'attribute-line':
        break
      case 'close': {
        const p = pageNow()
        const box = within().box
        // The scanner closes only what it opened, so the Koma AST pairs every closing line.
        if (!box) throw Error('Unpaired Koma AST closing line')
        if (line.inline && !line.closesAttributeLine) addLine(p, i)
        if (box.group && !box.group.written) emptyGroup(box)
        break
      }
      case 'text': {
        const p = pageNow()
        if (line.finding === 'stray-close-line') say('note', line.finding, at)
        else if (line.finding === 'dashes-not-rule') {
          // Shown as written; the rule is `***` (LANG-011).
          const dashes = /-(?:[ \t]*-){2,}/.exec(line.text)
          const from = line.from + (dashes?.index ?? 0)
          findings.push({
            level: 'warning',
            code: 'dashes-not-rule',
            line: at,
            range: { from: line.from, to: line.to - (line.text.endsWith('\r') ? 1 : 0) },
            fix: { from, to: from + (dashes?.[0].length ?? 0), insert: '***' },
          })
        } else if (line.finding === 'tab-indent') {
          // An element's margin is spaces: each tab becomes two (LANG-019).
          const margin = /^[ \t]*/.exec(line.text)?.[0] ?? ''
          findings.push({
            level: 'warning',
            code: 'tab-indent',
            line: at,
            range: { from: line.from, to: line.from + margin.length },
            fix: {
              from: line.from,
              to: line.from + margin.length,
              insert: margin.replaceAll('\t', '  '),
            },
          })
        } else if (line.finding === 'unclosed-element' || line.finding === 'unclosed-settings')
          say('error', line.finding, at, line.text.trim())
        else if (line.finding === 'missing-colon') {
          // The colon goes after the tag; the spaces before the content become its one space.
          const written = /^([ \t]*)\[(.*)\][ \t]*\r?$/.exec(line.text)
          const inner = written?.[2] ?? ''
          const gap = written ? missingColon(inner) : undefined
          const start = line.from + (written?.[1]?.length ?? 0) + 1
          // A tag written without content takes its colon just before the closing bracket.
          const end = start + inner.trimEnd().length
          findings.push({
            level: 'error',
            code: 'missing-colon',
            line: at,
            detail: line.text.trim(),
            range: { from: line.from, to: line.to },
            ...(gap
              ? { fix: { from: start + gap.at, to: start + gap.content, insert: ': ' } }
              : written
                ? { fix: { from: end, to: end, insert: ':' } }
                : {}),
          })
        } else if (line.finding) say('note', line.finding, at, line.text.trim())
        else if (line.name) names.push({ name: line.name, line: at, detail: line.text.trim() })
        // A line diagnosed as a would-be element is half-written source, not text: it is never
        // part of a box, and an unclosed opener holds the rest of the page (LANG-006, LANG-008).
        const wouldBe = line.finding === 'missing-colon' || line.finding === 'unclosed-element'
        if (!within().holder && (wouldBe || p.unclosed)) {
          if (line.finding === 'unclosed-element') p.unclosed = true
          delete p.raw
          break
        }
        addLine(p, i)
      }
    }
  }
  /** One setting of the page's block, as its YAML holds it (LANG-020, LANG-021). */
  const pageSetting = (line: ProjectedSetting, at: number) => {
    const p = pageNow()
    const seen = p.settings
    // `koma` is kept for a future language version (LANG-002); it sets nothing now.
    if (line.key === 'koma') say('warning', 'reserved-setting', at, line.key)
    else if (seen.has(line.key)) say('error', 'duplicate-setting', at, line.key)
    else if (!PAGE_KEYS.has(line.key)) {
      say(
        'warning',
        OUT_OF_SCOPE.has(line.key) ? 'setting-out-of-scope' : 'unknown-setting',
        at,
        line.key,
      )
      // The first page's `---` is not the deck's: deck settings go in `===` (LANG-002).
      const said = findings.at(-1)
      if (said && context.first && DECK_KEYS.has(line.key)) said.hints = ['deck-settings']
    } else if (
      (line.key === 'logo' || line.key === 'logo-alt') &&
      logoValue(line, line.key) === undefined
    )
      say('warning', 'bad-value', at, line.key)
    else if (line.key === 'logo' || line.key === 'logo-alt') {
      seen.add(line.key)
      takeLogo(p.node, line.key, line.value, at)
    } else {
      seen.add(line.key)
      if (line.key === 'skip' || line.key === 'duration' || isMotionSetting(line.key))
        slideSettings.push({ line: at, key: line.key })
      if (isMotionSetting(line.key)) {
        const motion = readMotionSetting(line.key, line.value)
        if (motion === undefined) say('warning', 'bad-value', at, `${line.key}: ${line.value}`)
        else p.node.attrs.push([line.key, word(motion)])
      } else if (line.key === 'layout') {
        if (text(p.node, 'layout') !== undefined) say('warning', 'duplicate-setting', at, line.key)
        else p.node.attrs.push(['layout', word(line.value)])
      } else if (line.key === 'id') p.node.attrs.push(['id', word(line.value)])
      else if (line.key === 'class') p.node.attrs.push(['class', str(line.value)])
      else if (line.key === 'lang') p.node.attrs.push(['lang', word(line.value)])
      else if (line.key === 'paginate' || line.key === 'skip') {
        if (BOOLEAN.test(line.value)) p.node.attrs.push([line.key, word(line.value)])
        else say('warning', 'bad-value', at, `${line.key}: ${line.value}`)
      }
      // The page's planned time, as minutes and seconds (LANG-029); another value plans none.
      else if (line.key === 'duration') {
        if (readClock(line.value) !== undefined) p.node.attrs.push(['duration', word(line.value)])
        else say('warning', 'bad-value', at, `duration: ${line.value}`)
      }
      // The line along this page's edges (PAGE-008): its border declarations, the rest said.
      else if (line.key === 'style') {
        const read = readPageStyle(line.value)
        for (const problem of read.problems) say('warning', 'bad-value', at, `style: ${problem}`)
        p.node.attrs.push(['style', str(line.value)])
      }
      // Read, but drawing and export do not yet take it per page: said, not taken silently.
      else say('warning', 'setting-not-applied', at, line.key)
    }
  }
  /** A block read whole, notes or a memo: its lines, in the page it opens. */
  const whole = (block: { open: ProjectedLine; lines: number }) => {
    here = block.open
    lines += block.lines
    if (!page) open(block.open.line.index)
    return pageNow()
  }
  const visitor: ProjectVisitor = {
    line(line) {
      here = line
      lines += 1
      if (!page) open(line.line.index)
      reservedDelimiter(line.line, found)
      if (line.line.kind === 'text' && line.line.text.trim() === ':') colons.push(line.line)
      project(line.line)
    },
    settings({ source, lines: body }) {
      lines += body.length
      if (source.of !== 'page') throw Error('Koma AST deck settings on a page')
      const block = context.decode(source)
      blocks.push(block)
      readSettings(block, body, found, pageSetting)
    },
    notes(notes) {
      // Only presenter paths read this source. No nested source is parsed as slide structure.
      whole(notes).boxes.push({ node: notesNode(notes, findings), items: [] })
    },
    memo(memo) {
      const p = whole(memo).node
      p.memos = [...(p.memos ?? []), pageMemo(memo, findings)]
    },
  }
  part.each(visitor)
  here = undefined
  const p = pageNow()
  // A first notes line that reads like a time sum is offered a move into `duration:` (LANG-029).
  const notesTimeFindings = notesTime(
    src,
    {
      range: p.node.src as Source,
      notes: p.boxes.find((b) => text(b.node, 'role') === 'notes')?.node.src,
      planned: p.settings.has('duration'),
      authored,
    },
    blocks,
  )
  // The page's komas in the order they are written, the body where its text starts: that is
  // the order they stack and are read in (LANG-013). A body with no text comes last.
  const at = p.bodyAt ?? p.boxes.length
  for (const b of p.boxes.slice(0, at)) p.node.children.push(build(b, context.underscores))
  if (p.body) {
    const flow = build(p.body, context.underscores)
    // A run of bare text that holds only footnote definitions draws nothing: its notes stay in a
    // holder of their own until the page gathers them (LANG-024), and no empty box is left.
    flow.children = flow.children.filter((c) => {
      if (!isNode(c) || c.generated !== 'unplaced-text') return true
      const written = c.children.filter((d) => isNode(d) || d.trim())
      if (!written.length || !written.every((d) => isNode(d) && d.head === 'fn')) {
        // The run spans its first block to its last, without a line's closing CR.
        const from = nodes(c)[0]?.at?.from
        const last = nodes(c).at(-1)?.at?.to
        if (from !== undefined && last !== undefined) {
          const to = src[last - 1] === '\r' ? last - 1 : last
          c.at = { from, to, body: { from, to } }
        }
        return true
      }
      p.node.children.push(node('container', [['role', word('unplaced')]], written))
      return false
    })
    if (flow.children.some((c) => isNode(c) || c.trim())) p.node.children.push(flow)
  }
  for (const b of p.boxes.slice(at)) p.node.children.push(build(b, context.underscores))
  const tables: Finding[] = []
  const crops: Finding[] = []
  const labels: Finding[] = []
  const inline: Finding[] = []
  lineLabels(p.node, src, labels)
  checkTables(p.node, sayInto(tables))
  checkCrops(p.node, sayInto(crops))
  checkFigures(p.node, src, crops)
  checkCharts(p.node, src, crops)
  checkShapes(p.node, src, crops)
  reservedInline(p.node, src, inline)
  deepHeadings(p.node, src, inline)
  return {
    node: p.node,
    findings: {
      ...found,
      notesTime: notesTimeFindings,
      labels,
      tables,
      crops,
      inline,
      colons: colons.map((line) => emptyDefinition(line, src)),
    },
    logo,
    names,
    lines,
    slideSettings,
  }
}
