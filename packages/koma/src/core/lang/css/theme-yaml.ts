import type { Finding } from '../core'
import { type Line, scanLines } from '../parser/lines'
import { parseYamlSettings } from '../parser/yaml-settings'
import { problemText, readDefinitions } from '../semantics/charts/formula'
import { writtenFunctions } from '../semantics/charts/koma-curve'
import { builtinKomaTag, type KomaTagDeclarations } from '../semantics/koma-tags'
import { readWritten } from '../text'
import { attr, isElement, type Node, nodes, text } from '../tree'
import {
  type MathFont,
  themeBoxStyles,
  themeFrame,
  themeLayoutNames,
  themeMathFont,
  themePageStyles,
  themeTags,
} from './theme-settings'

type Frame = readonly [number, number, number, number]
const FRAME_KEYS = ['x', 'y', 'w', 'h'] as const

/**
 * The frame a sample element names: its `slot`, else its own name when it is placed by name (a
 * built-in tag with a frame of its own, or a declared tag). A plain box, a figure or table that
 * flows in the body, and an unknown element (reported as unknown) name none.
 */
const frameName = (element: Node, tags: KomaTagDeclarations): string | undefined => {
  const slot = text(element, 'slot')
  if (slot) return slot
  const name = text(element, 'name')
  return name && (builtinKomaTag(name)?.defaultSlot || Object.hasOwn(tags, name)) ? name : undefined
}

/** Where a sample element starts, up to the end of its first line, for a finding's range. */
const firstLine = (source: string, element: Node) => {
  const from = element.src?.from ?? 0
  const end = source.indexOf('\n', from)
  const to = end < 0 ? source.length : end
  return { from, to: source[to - 1] === '\r' ? to - 1 : to }
}

/**
 * A theme's layout frames come from its sample elements (THM-011): on a page with a `layout`,
 * an element that gives `x`, `y`, `w` and `h` defines the frame of its name (`[title …]`
 * defines `title`, `[box slot=left …]` defines `left`). The first definition wins; a second
 * one, or a named sample without a position and size, is reported and defines nothing.
 * Nothing is rewritten. Sample text stays in the theme document and is never copied. Every other
 * element on the page is one of the layout's decorations (THM-016), kept as written.
 */
export function themeSlotSamples(
  source: string,
  tree: Node,
  pageSize: { width: number; height: number },
  tags: KomaTagDeclarations = {},
) {
  const layouts: Record<string, Record<string, Frame>> = Object.create(null)
  const decorations: Record<string, string[]> = Object.create(null)
  const findings: Finding[] = []
  const problems: string[] = []
  for (const page of nodes(tree)) {
    if (page.src?.kind !== 'page') continue
    const layout = text(page, 'layout')
    if (!layout) continue
    for (const element of nodes(page)) {
      if (!isElement(element)) continue
      const name = frameName(element, tags)
      // A known element that names no frame is a decoration of the layout (THM-016): its text
      // as written, drawn behind every page of the layout. Speaker notes are the page's own.
      if (!name) {
        const tag = text(element, 'name') ?? 'box'
        // An unknown element is reported as unknown and drawn nowhere, as on any page.
        const known = Boolean(builtinKomaTag(tag)) || Object.hasOwn(tags, tag)
        if (known && text(element, 'role') !== 'notes' && tag !== 'notes') {
          decorations[layout] ??= []
          decorations[layout].push(source.slice(element.src.from, element.src.to))
        }
        continue
      }
      // A frame attribute written twice is ambiguous, like a repeated YAML key: it defines none.
      const written = (key: string) =>
        [...element.attrs, ...(element.authoredAttrs ?? [])].filter(([k]) => k === key).length
      const repeated = FRAME_KEYS.some((key) => written(key) > 1)
      const values = repeated ? [] : FRAME_KEYS.map((key) => attr(element, key))
      const line = element.line ?? 1
      const range = firstLine(source, element)
      const frame = repeated
        ? 'repeats x, y, w or h'
        : values.every((value) => value === undefined)
          ? 'needs a position and a size'
          : themeFrame(values, pageSize)
      if (typeof frame === 'string') {
        findings.push({
          level: 'warning',
          code: 'theme-slot-no-geometry',
          line,
          detail: name,
          range,
        })
        problems.push(`line ${line}: layout ${layout}: frame ${name} ${frame}`)
        continue
      }
      layouts[layout] ??= Object.create(null)
      const frames = layouts[layout] as Record<string, Frame>
      if (frames[name]) {
        findings.push({ level: 'warning', code: 'theme-slot-duplicate', line, detail: name, range })
        problems.push(`line ${line}: layout ${layout}: frame ${name} is already defined`)
        continue
      }
      frames[name] = frame
    }
  }
  return { layouts, decorations, findings, problems }
}

/** Read declarations from exact settings ranges and frames from positioned sample elements. */
export function readThemeDeclarations(source: string, pageSize: { width: number; height: number }) {
  const lines = scanLines(source).lines
  const problems: string[] = []
  const tags: Record<string, { extends: string }> = Object.create(null)
  let mathFont: MathFont | undefined
  let pageStyles: Record<string, string> = Object.create(null)
  let layoutNames: Record<string, string> = Object.create(null)
  let boxStyles: { name: string; label: string }[] = []
  let functions: Record<string, string> = {}
  const written = readWritten(source)
  problems.push(
    ...written.findings
      .filter((finding) => finding.code === 'unclosed-settings')
      .map((finding) => `line ${finding.line ?? 1}: unclosed settings`),
  )
  const globalOpen = lines.findIndex(
    (line) => line.kind === 'front' && line.of === 'deck' && line.edge === 'open',
  )
  if (globalOpen >= 0) {
    const open = lines[globalOpen]
    const close = lines
      .slice(globalOpen + 1)
      .find((line) => line.kind === 'front' && line.of === 'deck' && line.edge === 'close')
    if (open && close) {
      const result = parseYamlSettings(
        source.slice(Math.min(source.length, open.to + 1), close.from),
        open.index + 2,
      )
      problems.push(...result.problems.map((p) => `line ${p.line}: ${p.message}`))
      const values = result.values
      if (values?.has('mathFont')) {
        const read = themeMathFont(values.get('mathFont'))
        mathFont = read.font
        problems.push(...read.problems)
      }
      if (values?.has('pageStyles')) {
        const read = themePageStyles(values.get('pageStyles'))
        pageStyles = read.styles
        problems.push(...read.problems)
      }
      if (values?.has('layoutNames')) {
        const read = themeLayoutNames(values.get('layoutNames'))
        layoutNames = read.names
        problems.push(...read.problems)
      }
      if (values?.has('boxStyles')) {
        const read = themeBoxStyles(values.get('boxStyles'))
        boxStyles = read.styles
        problems.push(...read.problems)
      }
      if (values?.has('functions')) {
        // The theme's functions for curves (LANG-031), checked as a deck's are.
        const written = writtenFunctions(values.get('functions'))
        if (!written) problems.push('functions must map heads such as f(t) to formulas')
        else {
          functions = written
          for (const { head, problem } of readDefinitions(written).problems)
            problems.push(`functions: ${head}: ${problemText(problem)}`)
        }
      }
      if (values?.has('tags')) {
        const read = themeTags(values.get('tags'))
        Object.assign(tags, read.tags)
        problems.push(...read.problems)
      }
    }
  }
  const samples = themeSlotSamples(source, written.tree, pageSize, tags)
  problems.push(...samples.problems)
  return {
    tags,
    mathFont,
    pageStyles,
    layoutNames,
    boxStyles,
    functions,
    layouts: samples.layouts,
    decorations: samples.decorations,
    declaredLayouts: Object.keys(samples.layouts),
    findings: samples.findings,
    problems,
  }
}

/** Lines belonging to the theme-specific nested mappings handled above. */
export function themeDeclarationLines(lines: readonly Line[]): Set<number> {
  const result = new Set<number>()
  let nested = false
  for (const line of lines) {
    if (line.kind === 'setting') {
      nested =
        line.of === 'deck' &&
        ['tags', 'mathFont', 'pageStyles', 'layoutNames', 'boxStyles'].includes(line.key)
      if (nested) result.add(line.index + 1)
    } else if (line.kind === 'setting-other' && nested && /^[ \t]+\S/.test(line.text)) {
      result.add(line.index + 1)
    } else if (line.kind !== 'blank' && line.kind !== 'comment') nested = false
  }
  return result
}
