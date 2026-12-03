/**
 * Koma text, the file people write (LANG-002 to LANG-012, ADR-0014): `---` pages, boxes in
 * brackets, Markdown and LaTeX inside. Reading gives the core tree; every box built from a
 * bracket keeps where it was written, so an edit rewrites only that (LANG-014).
 *
 * Reading and resolving are apart (ADR-0020): `readWritten` reads what is written, slots by name
 * and the layout as named; `resolve` places the slots on their layout and reports what does
 * not fit. `readText` is the two together.
 */

import { astProjectScan, type ProjectScan } from './ast/scan'
import type { Finding, FindingCode } from './core'
import { printValue } from './core'
import { lineFeeds } from './format/line-feeds'
import { parseKoma } from './parser'
import { attributeRank } from './parser/attribute-order'
import { scanLines, structureFragment } from './parser/lines'
import { KOMA_UNDERSCORES, type Underscores } from './parser/markdown/markdown'
import {
  ATTRIBUTE_ASSIGNMENT,
  formatTagToken,
  readContinuedTag,
  readTag,
  SELECTOR,
  SELECTOR_PART,
  type Tag,
  textValue,
} from './parser/tag'
import { isValueList, listText, readValueList } from './parser/value-kinds'
import { problemText, readDefinitions } from './semantics/charts/formula'
import { themeFunctionsOf } from './semantics/charts/koma-curve'
import { MOTION_SETTINGS, resolveStepMotion } from './semantics/elements/motion'
import type { KomaTagDeclarations } from './semantics/koma-tags'
import type { CustomKomaLayouts } from './semantics/pages/koma-layouts'
import { checkLogos, deckLogo, type LogoLines } from './semantics/pages/logo'
import { THEME_PADDING } from './semantics/pages/page-padding'
import { isPaper, readDocumentType, readPageSize } from './semantics/pages/page-size'
import { type PageResolveContext, resolvePage } from './semantics/pages/resolve-page'
import { projectPreamble } from './semantics/project-head'
import { type NameLine, projectPage } from './semantics/project-page'
import { knownTags, restoreWritten } from './semantics/unknown-tags'
import { type Attr, attr, isElement, type Node, nodes, str, text, type Value, word } from './tree'

/** Whether a written value is a list left open (LANG-037). */
const openList = (raw: string | undefined) => {
  if (raw === undefined || !isValueList(raw)) return false
  const read = readValueList(raw)
  return 'problem' in read && read.problem === 'unclosed'
}

import { yamlDecoder } from './parser/yaml-blocks'

/** Koma text read: the core tree, what the reader found, and the deck's settings. */
export interface Read {
  tree: Node
  findings: Finding[]
  /** The settings as written (LANG-002), `size` among them. */
  settings: Record<string, string>
}

/** Koma text read and resolved: what every caller that draws or edits a deck reads. */
export const readText = (
  src: string,
  layouts?: CustomKomaLayouts,
  tags?: KomaTagDeclarations,
): Read => resolve(readWritten(src), layouts, tags)

const writtenFindings = new WeakMap<Read, readonly Finding[]>()

/**
 * Lines that are only a bracketed name, without `:`, whose name is not a built-in tag: text, said
 * only when the theme knows the name as a tag or a frame of its layouts (LANG-006).
 */
const nameLines = new WeakMap<Node, readonly (readonly NameLine[])[]>()

/** The names a theme gives: its tags and the frames of its layouts (LANG-007, THM-011). */
function themeNames(layouts?: CustomKomaLayouts, tags?: KomaTagDeclarations): Set<string> {
  const names = new Set(Object.keys(tags ?? {}))
  for (const [layout, frames] of Object.entries(layouts ?? {}))
    if (!layout.startsWith('@')) for (const frame of Object.keys(frames)) names.add(frame)
  return names
}

/**
 * The functions a deck's curves may call (LANG-031): its theme's, then its own, which win by
 * name. What its own `functions:` cannot define is said where it is written.
 */
function curveDefinitions(tree: Node, layouts: CustomKomaLayouts | undefined, findings: Finding[]) {
  const theme = themeFunctionsOf(layouts)
  let own: { line?: number; written?: Record<string, string> } = {}
  try {
    own = JSON.parse(text(tree, 'functions') ?? '{}')
  } catch {
    // Malformed functions JSON falls back to an empty registry.
  }
  const written = own.written ?? {}
  // The theme's are reported with the theme; a name the deck writes again is the deck's.
  const names = new Set(Object.keys(written).map((head) => head.split('(')[0]?.trim()))
  const kept = Object.fromEntries(
    Object.entries(theme).filter(([head]) => !names.has(head.split('(')[0]?.trim())),
  )
  const result = readDefinitions({ ...kept, ...written })
  for (const { head, problem } of result.problems)
    if (Object.hasOwn(written, head))
      findings.push({
        level: 'warning',
        code: 'bad-value',
        ...(own.line === undefined ? {} : { line: own.line }),
        detail: `functions: ${head}: ${problemText(problem)}`,
      })
  return result.definitions
}

/**
 * Each page's layout applied, in place (LANG-010): its slots placed in their frames, a page
 * without a layout, or with one not known, given the default, and what does not fit reported.
 * What every page shares is worked out once for the deck; each page is then resolved on its own.
 */
export function resolve(
  read: Read,
  layouts?: CustomKomaLayouts,
  tags?: KomaTagDeclarations,
  /**
   * The caller owns this projection and never resolves it again, as a deck built from one
   * revision does: nothing is kept to restore the written tree from, which costs a full copy.
   */
  once = false,
): Read {
  const original = writtenFindings.get(read)
  if (!original && !once) writtenFindings.set(read, [...read.findings])
  read.findings = [...(original ?? read.findings)]
  restoreWritten(read.tree, once)
  const context = resolveContext(read, layouts, tags)
  const pages = nodes(read.tree)
  const named = nameLines.get(read.tree)
  const resolved = pages.map((page, index) => resolvePage(page, named?.[index] ?? [], context))
  for (const page of resolved) read.findings.push(...page.unknownTags)
  for (const page of resolved) read.findings.push(...page.nameText)
  read.findings.push(...context.functionFindings)
  // Where each id is, to say when a line names a box on another page (INS-010).
  const otherPages = new Map<string, number>()
  for (const [index, page] of resolved.entries())
    for (const id of page.ids) if (!otherPages.has(id)) otherPages.set(id, index + 1)
  for (const page of resolved)
    for (const finding of page.findings) {
      const id = page.targets.get(finding)
      const elsewhere = id === undefined ? undefined : otherPages.get(id)
      read.findings.push(
        elsewhere === undefined
          ? finding
          : { ...finding, detail: `${finding.detail} (page ${elsewhere})` },
      )
    }
  return read
}

/** What the deck gives every page to resolve, and what its own `functions:` cannot define. */
export function resolveContext(
  read: Read,
  layouts: CustomKomaLayouts | undefined,
  tags: KomaTagDeclarations | undefined,
): PageResolveContext & { functionFindings: Finding[] } {
  const { tree } = read
  const length = (key: string) => {
    const value = attr(tree, key)
    return value?.type === 'length' ? value.n : 0
  }
  const functionFindings: Finding[] = []
  return {
    tags: knownTags(tags),
    themeNames: themeNames(layouts, tags),
    layouts,
    layout: text(tree, 'layout'),
    kind: readDocumentType(read.settings.type ?? '') ?? 'slide',
    size: { width: length('w'), height: length('h') },
    css: text(tree, 'css') ?? '',
    theme: layouts?.[THEME_PADDING],
    logo: deckLogo(tree),
    definitions: curveDefinitions(tree, layouts, functionFindings),
    said: read.findings.filter(
      (f) => f.code === 'duplicate-slot' || f.code === 'complex-title-content',
    ),
    functionFindings,
  }
}

/**
 * What the deck's kind says of the rest (PAGE-003), as the lightest notes: paper with no kind is
 * drawn as slides, and a document or a poster keeps, without using, what only slides use.
 */
function kindFindings(
  head: ReturnType<typeof projectPreamble>,
  pages: readonly ReturnType<typeof projectPage>[],
  wroteStepEffect: boolean,
): Finding[] {
  const found: Finding[] = []
  const { settings, settingLines } = head
  const written = settings.size
  const size = written === undefined ? undefined : readPageSize(written)
  const sizeLine = settingLines.size
  // A kind written with a value of another type is said as a bad value, not as no kind.
  const kindWritten =
    settingLines.type !== undefined ||
    head.findings.typed.some((f) => f.code === 'bad-value' && f.detail === 'type')
  if (written !== undefined && !kindWritten && size && isPaper(size) && sizeLine !== undefined)
    found.push({ level: 'note', code: 'type-not-set', line: sizeLine, detail: written })
  const kind = settings.type === undefined ? undefined : readDocumentType(settings.type)
  if (kind !== 'article' && kind !== 'poster') {
    if (wroteStepEffect)
      for (const page of pages) found.push(...resolveStepMotion(page.node).findings)
    return found
  }
  const ignored = (line: number | undefined, detail: string) => {
    if (line !== undefined) found.push({ level: 'note', code: 'type-unused-feature', line, detail })
  }
  ignored(settingLines['total-duration'], 'total-duration')
  for (const key of MOTION_SETTINGS) ignored(settingLines[key], key)
  const walk = (n: Node) => {
    if (text(n, 'role') === 'notes') ignored(n.line, 'notes')
    else if (isElement(n)) {
      if (attr(n, 'step') !== undefined) ignored(n.line, 'step')
      if (attr(n, 'step-effect') !== undefined) ignored(n.line, 'step-effect')
    }
    for (const child of nodes(n)) walk(child)
  }
  for (const page of pages) {
    for (const { line, key } of page.slideSettings) ignored(line, key)
    walk(page.node)
  }
  return found.sort((a, b) => (a.line ?? 0) - (b.line ?? 0))
}

/**
 * Koma text as written (LANG-002 to LANG-012): pages, komas and their content, nothing resolved.
 * Read through the Koma AST, the one parse of a source (LANG-013).
 */
export function readWritten(src: string, underscores: Underscores = KOMA_UNDERSCORES): Read {
  return projectWritten(src, astProjectScan(src, parseKoma(src)), underscores)
}

/** Semantic projection of the lines the Koma AST classified; reached only through the Koma AST. */
export function projectWritten(
  written: string,
  scanned: ProjectScan,
  underscores: Underscores = KOMA_UNDERSCORES,
): Read {
  const src = lineFeeds(written)
  // The AST owns structural boundaries and offsets; YAML owns values and syntax. Each complete
  // block is decoded atomically, in source order, without silently taking part of invalid YAML.
  const decode = yamlDecoder(src)
  const head = projectPreamble(src, scanned.preamble, decode)
  const pages = scanned.pages.map((part, index) =>
    projectPage(src, part, { first: index === 0, underscores, decode }),
  )
  const { root } = head
  for (const page of pages) root.children.push(page.node)
  // What the parts find is said kind by kind, each kind in source order.
  const findings: Finding[] = []
  const say = (level: Finding['level'], code: FindingCode, line: number, detail?: string) =>
    findings.push(detail === undefined ? { level, code, line } : { level, code, line, detail })
  for (const kind of ['reserved', 'yaml', 'typed', 'walk'] as const) {
    findings.push(...head.findings[kind])
    for (const page of pages) findings.push(...page.findings[kind])
  }
  for (const page of pages) findings.push(...page.findings.notesTime)
  if (scanned.openFence) {
    const lines = pages.reduce((count, page) => count + page.lines, head.lines)
    say('warning', 'unclosed-fence', lines, scanned.openFence)
  }
  const logoLines = new Map<Node, LogoLines>()
  if (head.logo) logoLines.set(root, head.logo)
  for (const page of pages) if (page.logo) logoLines.set(page.node, page.logo)
  checkLogos(
    root,
    pages.map((page) => page.node),
    logoLines,
    say,
  )
  for (const kind of ['labels', 'tables', 'crops', 'inline', 'colons'] as const)
    for (const page of pages) findings.push(...page.findings[kind])
  findings.push(...kindFindings(head, pages, src.includes('step-effect')))
  if (pages.some((page) => page.names.length))
    nameLines.set(
      root,
      pages.map((page) => page.names),
    )
  return { tree: root, findings, settings: head.settings }
}

/**
 * An attribute as the GUI writes it: quoted only where the formatter would keep the quotes
 * (LANG-019, FMT-009), so an edit leaves a formatted tag formatted.
 */
const attributeWord = (key: string, value: Value): string =>
  formatTagToken(`${key}=${writeValue(value)}`)

/** How a value is written in Koma text: a percentage to a tenth with its unit, 0 bare (LANG-004). */
function writeValue(v: Value): string {
  if (v.type === 'length' && v.unit === '%') return percentText(v.n)
  if (v.type === 'string') return JSON.stringify(v.value)
  if (v.type === 'word') {
    const read = readTag(`box value=${v.value}`, false)
    const parsed = read?.attrs[0]?.[1]
    if (
      !read ||
      read.colon ||
      read.tokens.length !== 2 ||
      read.attrs.length !== 1 ||
      parsed?.type !== 'word' ||
      parsed.value !== v.value
    )
      return JSON.stringify(v.value)
  }
  return printValue(v)
}

/** A percentage as Koma text writes it: to a tenth, with its unit; 0 needs none (LANG-004). */
export function percentText(n: number): string {
  const tenth = Math.round(n * 10) / 10
  return tenth === 0 ? '0' : `${tenth}%`
}

export interface TextChange {
  from: number
  to: number
  insert: string
}

/** Whether `spelled` (`#id` or `.a.b`) in a name reads back as `value` for `key`. */
function readsBack(key: 'id' | 'class', spelled: string, value: Value): boolean {
  if (value.type !== 'string' && value.type !== 'word') return false
  const asked = value.value
  const parts = SELECTOR.exec(`box${spelled}`)
  if (!parts || spelled === '') return false
  if (key === 'id') return parts[2] === `#${asked}`
  return (parts[3] ?? '').slice(1).split('.').join(' ') === asked
}

function selectorSpelling(key: 'id' | 'class', value: Value | null | undefined): string {
  if (value?.type !== 'string' && value?.type !== 'word') return ''
  const spelled =
    key === 'id'
      ? `#${value.value}`
      : value.value
          .split(/\s+/)
          .filter(Boolean)
          .map((name) => `.${name}`)
          .join('')
  return readsBack(key, spelled, value) ? spelled : ''
}

/** Tag-only readback avoids reparsing a whole document on every drag or style change. */
function preservesTag(
  src: string,
  box: Node,
  rewritten: string,
  updates: Readonly<Record<string, Value | null>>,
  replacedTo: number,
): boolean {
  const at = box.src
  if (!at) return false
  const newline = /\n|\r(?!\n)/g
  newline.lastIndex = Math.max(at.head.to, at.body.from - 1)
  const end = newline.exec(src)?.index ?? src.length
  // Keep the following LF in view during normalization so a trailing CRLF is not split.
  const original = lineFeeds(src.slice(at.from, end + 1)).slice(0, end - at.from)
  const candidate =
    original.slice(0, at.head.from - at.from) +
    lineFeeds(rewritten) +
    original.slice(replacedTo - at.from)
  const close = at.form === 'open' ? '\n]\n' : '\n'
  const continued = at.form === 'open' && original.includes('\n')
  const start = continued
    ? Math.max(src.lastIndexOf('\n', at.from - 1), src.lastIndexOf('\r', at.from - 1)) + 1
    : at.from
  const indentFrom = start === 0 && src.startsWith('\ufeff') ? 1 : start
  const leading = src.slice(indentFrom, at.from)
  const margin = /^[ \t]*$/.test(leading) ? leading.length : 0
  const leftTag = (written: string) => {
    if (!continued || !written.includes('\n')) return scanLines(written + close, 'page').lines[0]
    const physical = written.split('\n')
    const read = readContinuedTag((physical[0] ?? '').slice(1), physical, 0, margin)
    return read?.tag.colon ? { kind: 'open' as const, tag: read.tag } : undefined
  }
  const before = leftTag(original)
  const after = leftTag(candidate)
  if (
    !before ||
    !after ||
    (before.kind !== 'one' && before.kind !== 'open') ||
    after.kind !== before.kind
  )
    return false
  if (
    before.tag.end !== at.head.to - at.head.from ||
    (before.tag.name ?? 'box') !== (after.tag.name ?? 'box')
  )
    return false
  if (
    before.kind === 'one' &&
    after.kind === 'one' &&
    original.slice(before.content.from, before.content.to) !==
      candidate.slice(after.content.from, after.content.to)
  )
    return false
  if (
    before.tag.bareWords.map((w) => w.t).join(' ') !== after.tag.bareWords.map((w) => w.t).join(' ')
  )
    return false
  const attrs = (tag: Tag): Attr[] => {
    const found: Attr[] = []
    if (tag.id !== null) found.push(['id', word(tag.id)])
    if (tag.classes.length) found.push(['class', str(tag.classes.join(' '))])
    return [...found, ...tag.attrs]
  }
  const left = attrs(before.tag),
    right = attrs(after.tag)
  const untouched = (values: readonly Attr[]) =>
    values.filter(([key]) => !Object.hasOwn(updates, key))
  if (JSON.stringify(untouched(left)) !== JSON.stringify(untouched(right))) return false
  const problems = (tag: Tag) =>
    tag.problems
      .filter(({ key }) => !Object.hasOwn(updates, key))
      .map(({ key, code }) => ({ key, code }))
  if (JSON.stringify(problems(before.tag)) !== JSON.stringify(problems(after.tag))) return false
  for (const [key, value] of Object.entries(updates)) {
    const actual = right.find(([name]) => name === key)?.[1]
    if (value === null) {
      if (actual !== undefined) return false
      continue
    }
    const asked = textValue(key, writeValue(value))
    // A list reads as the text its attribute takes, so a list written for a quoted one is the same.
    const plain = (v: Value) =>
      v.type === 'string' || v.type === 'word'
        ? v.value
        : v.type === 'list' && !v.problem
          ? listText(key, v.items)
          : v.type === 'number' && v.written !== undefined
            ? v.written
            : undefined
    const [want, got] = actual ? [plain(asked), plain(actual)] : []
    if (
      !actual ||
      (want !== undefined && got !== undefined
        ? want !== got
        : JSON.stringify(asked) !== JSON.stringify(actual))
    )
      return false
  }
  return true
}

/**
 * Sets attributes on a box read from Koma text (LANG-014); null removes one. Only the box's tag changes: the
 * other attributes keep their order and spelling, and the content, other lines, comments and
 * blank lines stay as written. Returns null for a box that was not written in brackets.
 */
export function setAttrs(
  src: string,
  box: Node,
  updates: Readonly<Record<string, Value | null>>,
): TextChange | null {
  if (!box.src) return null
  const { from, to } = box.src.head
  const text = src.slice(from, to)
  const h = readTag(text, false)
  if (!h) return null
  updates = Object.fromEntries(Object.entries(updates).flatMap(([key, value]) => [[key, value]]))
  // A list left open may hold what was meant as the next attributes: such a tag is left as
  // written rather than rewritten around it (LANG-037).
  if (h.tokens.some(({ t }) => openList(ATTRIBUTE_ASSIGNMENT.exec(t)?.[2]))) return null
  const edits: { at: number; end: number; insert: string }[] = []
  const done = new Set<string>()
  const newSelectors = new Map<number, string[]>()
  const removed = new Set<number>()
  const unchangedSelectors = new Set<string>()
  for (const [key, current] of [
    ['id', h.id],
    ['class', h.classes.join(' ')],
  ] as const) {
    const value = updates[key]
    if (
      current &&
      (value?.type === 'word' || value?.type === 'string') &&
      value.value === current
    ) {
      unchangedSelectors.add(key)
      done.add(key)
    }
  }
  // `#id` and `.class` in the name count before `id=` and `class=` (LANG-004): a new value goes
  // where the value that counts is written, as it is spelled there; taking one out takes every
  // place it is written, so a value written elsewhere does not come to count instead.
  const first = h.tokens[0]
  const selector = first ? SELECTOR.exec(first.t) : null
  if (first && selector) {
    let [, name = '', id = '', classes = ''] = selector
    const otherSpelling = (key: 'id' | 'class') =>
      h.tokens
        .slice(1)
        .some(({ t }) =>
          SELECTOR_PART.test(t)
            ? (t.startsWith('#') ? 'id' : 'class') === key
            : ATTRIBUTE_ASSIGNMENT.exec(t)?.[1] === key,
        )
    // Preserve a compact selector that already owns this value. Newly added selectors use spaces.
    const shorthand = (key: 'id' | 'class', written: string) => {
      if (unchangedSelectors.has(key)) return written
      if (!Object.hasOwn(updates, key) || (written === '' && otherSpelling(key))) return written
      const spelled = selectorSpelling(key, updates[key])
      if (!spelled) return ''
      done.add(key)
      if (!written) {
        const last = h.tokens.slice(1).findIndex(({ t }) => !SELECTOR_PART.test(t))
        const after =
          key === 'id' ? first : (h.tokens[last < 0 ? h.tokens.length - 1 : last] ?? first)
        const at =
          key === 'id' && !name && first.t.startsWith('.') ? first.at : after.at + after.t.length
        const parts =
          key === 'id'
            ? [spelled]
            : spelled
                .slice(1)
                .split('.')
                .map((name) => `.${name}`)
        newSelectors.set(at, [...(newSelectors.get(at) ?? []), ...parts])
        return ''
      }
      return spelled
    }
    id = shorthand('id', id)
    classes = shorthand('class', classes)
    const leading = newSelectors.get(first.at)
    const standaloneClass = first.t.startsWith('.') && SELECTOR_PART.test(first.t)
    const rewritten =
      leading || (standaloneClass && classes)
        ? [...(leading ?? []), ...(classes.match(/\.[^.]+/gu) ?? [])].join(' ')
        : `${name || (id || classes ? '' : 'box')}${id}${classes}` || 'box'
    newSelectors.delete(first.at)
    if (rewritten !== first.t)
      edits.push({ at: first.at, end: first.at + first.t.length, insert: rewritten })
  }
  h.tokens.forEach((tok, k) => {
    if (!k || !SELECTOR_PART.test(tok.t)) return
    const key = tok.t.startsWith('#') ? 'id' : 'class'
    if (!Object.hasOwn(updates, key) || unchangedSelectors.has(key)) return
    const spelled = selectorSpelling(key, updates[key])
    if (!spelled) removed.add(k)
    else if (!done.has(key)) {
      const insert = key === 'id' ? spelled : spelled.replace(/\./g, ' .').trimStart()
      edits.push({ at: tok.at, end: tok.at + tok.t.length, insert })
      done.add(key)
    } else if (key === 'class') removed.add(k)
  })
  h.tokens.forEach((tok, k) => {
    const m = k ? ATTRIBUTE_ASSIGNMENT.exec(tok.t) : null
    const key = m?.[1]
    if (key === undefined) return
    if (!Object.hasOwn(updates, key)) return
    const value = updates[key]
    // Null removes the attribute, every time it is written, with the space before it.
    if (value === null || value === undefined) removed.add(k)
    // A value goes only where the value that counts is: the first place it is written.
    else if (!done.has(key))
      edits.push({ at: tok.at, end: tok.at + tok.t.length, insert: attributeWord(key, value) })
    done.add(key)
  })
  // A new attribute goes at its place in FMT-009's order among those written, which do not move:
  // before the first written attribute that comes later in that order, or else at the end.
  const added = Object.entries(updates)
    .filter((e): e is [string, Value] => !done.has(e[0]) && e[1] !== null)
    .map(([key, value], order) => ({ key, value, order, rank: attributeRank(key) }))
    .sort((a, b) => a.rank - b.rank || a.order - b.order)
  const before = new Map<number, string[]>()
  const tail: string[] = []
  for (const { key, value, rank } of added) {
    const word = attributeWord(key, value)
    const k = h.tokens.findIndex((tok, at) => {
      const key = at ? ATTRIBUTE_ASSIGNMENT.exec(tok.t)?.[1] : undefined
      if (key === undefined) return false
      const removed = Object.hasOwn(updates, key) && updates[key] == null
      return !removed && attributeRank(key) > rank
    })
    if (k > 0) before.set(k, [...(before.get(k) ?? []), word])
    else tail.push(word)
  }
  for (const [k, words] of before) {
    const tok = h.tokens[k]
    if (!tok) continue
    const prefix = `${words.join(' ')} `
    const edit = edits.find((e) => e.at === tok.at)
    if (edit) edit.insert = prefix + edit.insert
    else edits.push({ at: tok.at, end: tok.at, insert: prefix })
  }
  // Attributes added to a one-line box with content need `:` before the content (LANG-005).
  const colon =
    added.length && box.src.form === 'one' && box.src.content && !box.src.colon ? ':' : ''
  const end = tail.map((word) => ` ${word}`).join('') + colon
  if (end) edits.push({ at: h.end, end: h.end, insert: end })
  for (const [at, words] of newSelectors) {
    edits.push({ at, end: at, insert: ` ${words.join(' ')}` })
  }
  // Remove a run of tokens without moving a surviving word to another physical row.
  const sameRow = (left: number, right: number) => !/[\r\n]/.test(text.slice(left, right))
  let replacedTo = to
  for (let k = 1; k < h.tokens.length; k++) {
    const token = h.tokens[k]
    if (!token || !removed.has(k)) continue
    const previous = h.tokens[k - 1]
    let end = token.at + token.t.length
    let next = h.tokens[k + 1]
    while (next && removed.has(k + 1) && sameRow(end, next.at)) {
      end = next.at + next.t.length
      next = h.tokens[++k + 1]
    }
    let at = token.at
    const before = previous ? previous.at + previous.t.length : at
    if (sameRow(before, at)) at = before
    else if (next && sameRow(end, next.at)) end = next.at
    else {
      const suffix = /^[ \t]*:?/.exec(src.slice(from + end))?.[0] ?? ''
      const colon = suffix.endsWith(':')
      if (!colon) {
        const lineBreak = Math.max(text.lastIndexOf('\n', at - 1), text.lastIndexOf('\r', at - 1))
        at = lineBreak - Number(text.slice(lineBreak - 1, lineBreak + 1) === '\r\n')
      }
      end += suffix.length - Number(colon)
      replacedTo = Math.max(replacedTo, from + end)
    }
    edits.push({ at, end, insert: '' })
  }
  let out = text
  for (const e of edits.sort((a, b) => b.at - a.at || b.end - a.end))
    out = out.slice(0, e.at) + e.insert + out.slice(e.end)
  return preservesTag(src, box, out, updates, replacedTo)
    ? { from, to: replacedTo, insert: out }
    : null
}

export const applyChange = (src: string, c: TextChange): string =>
  src.slice(0, c.from) + c.insert + src.slice(c.to)

/** A relocated source fragment is safe only if its full written meaning survives the new depth. */
export function relocateWritten(
  src: string,
  from: number,
  to: number,
  depth = 0,
): string | undefined {
  const fragment = structureFragment(src, from, to, depth)
  if (fragment === undefined) return undefined
  const at = (root: Node, offset: number): Node | undefined => {
    if (root.src?.from === offset && text(root, 'role') !== 'page') return root
    for (const child of nodes(root)) {
      const found = at(child, offset)
      if (found) return found
    }
    return undefined
  }
  const meaning = (n: Node): unknown => [
    n.head,
    n.attrs,
    n.children.map((c) => (typeof c === 'string' ? c : meaning(c))),
  ]
  const prefix = '[box:\n'.repeat(depth)
  const before = at(readWritten(src).tree, from)
  const after = at(
    readWritten(`${prefix + fragment}\n${']\n'.repeat(depth)}`).tree,
    prefix.length + (/^[ \t]*/.exec(fragment)?.[0].length ?? 0),
  )
  return before && after && JSON.stringify(meaning(before)) === JSON.stringify(meaning(after))
    ? fragment
    : undefined
}
