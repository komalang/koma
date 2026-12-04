/**
 * A box as the projection reads it from a bracket (LANG-004 to LANG-008): its node, what is
 * written in it, and where it is written; and the box built into the core tree.
 */

import type { Finding } from '../core'
import { readElementStyle } from '../css/element-style'
import { pageBreakProblems } from '../css/flow-columns'
import { parseBlocks, type Underscores } from '../parser/markdown/markdown'
import { SLOT_NAMES, type Tag } from '../parser/tag'
import { valueFindings } from '../parser/value-findings'
import {
  type Attr,
  attr,
  type GroupMotion,
  type Node,
  node,
  type Source,
  str,
  text,
  word,
} from '../tree'
import { readKomaCurve } from './charts/koma-curve'
import { readKomaLine } from './elements/koma-line'
import { lookAttributeFindings } from './elements/look-attributes'
import { calloutMarkerKind } from './elements/marker'
import { readStepEffect } from './elements/motion'
import { SHAPE_TYPES } from './elements/shape'
import { stepItemsValue, stepValue } from './elements/step'
import { rawKomaTag } from './koma-tags'
import { sayInto } from './project-common'

/** Lines of text, with where each starts in the file, or a box. */
type Item = { lines: string[]; starts: number[] } | { box: Box }
export interface Box {
  node: Node
  items: Item[]
  /**
   * A `[group]` read as written (LANG-027): it holds elements without being one, so what it holds
   * is placed where it would be without it. Whether anything was written in it is kept to say an
   * empty one.
   */
  group?: { written: boolean; motion?: Omit<GroupMotion, 'at' | 'line'> }
}

/**
 * Where a line is written: the innermost element enclosing it, the element that holds its text (a
 * group holds nothing of its own, LANG-027), the groups between the two and the nesting depth.
 */
export interface Within {
  box: Box | undefined
  holder: Box | undefined
  groups: Source[]
  /** The steps and entrance effects written on those groups (LANG-027, LANG-045). */
  motions: GroupMotion[]
  depth: number
}
export const OUTSIDE: Within = {
  box: undefined,
  holder: undefined,
  groups: [],
  motions: [],
  depth: 0,
}
export const inside = (outer: Within, box: Box): Within => {
  // A group always has its source (`boxFor`).
  const src = box.group ? box.node.src : undefined
  const motion = box.group?.motion
  return {
    box,
    holder: box.group ? outer.holder : box,
    groups: src ? [...outer.groups, src] : [],
    motions:
      src && motion
        ? [...outer.motions, { at: src, line: box.node.line ?? 0, ...motion }]
        : src
          ? outer.motions
          : [],
    depth: outer.depth + 1,
  }
}

/** Marks an element or a run of text with the groups it is written in (LANG-027). */
export function markGroups(n: Node, where: Within) {
  if (where.groups.length) n.groups = [...where.groups]
  if (where.motions.length) n.groupMotions = [...where.motions]
}
/**
 * The box a bracket opens (LANG-004): its attributes as written, each one it cannot take said
 * where it is written.
 */
export function boxFor(src: string, h: Tag, origin: Source, at: number, findings: Finding[]): Box {
  const say = sayInto(findings)
  const name = h.name ?? 'box'
  if (name === 'group') {
    // A group takes its id and classes, and a step and entrance effect that the elements in it
    // take as from an ancestor (LANG-027, LANG-045); any other attribute is kept and has no effect.
    const n = node('container', [['name', word(name)]])
    const motion: NonNullable<NonNullable<Box['group']>['motion']> = {}
    for (const [key, v] of h.attrs) {
      if (key === 'step') {
        const step = stepValue(v)
        if (step === undefined) say('warning', 'bad-value', at, key)
        else motion.step ??= step
        continue
      }
      if (key === 'step-effect') {
        const effect = readStepEffect(
          v.type === 'word' || v.type === 'string' ? v.value : undefined,
        )
        if (effect === undefined) say('warning', 'bad-value', at, key)
        else motion.effect ??= effect
        continue
      }
      findings.push({
        level: 'warning',
        code: 'group-attribute',
        line: at,
        detail: key,
        range: { from: origin.head.from, to: origin.head.to },
      })
    }
    n.line = at
    n.src = { ...origin, kind: 'element' }
    const moves = motion.step !== undefined || motion.effect !== undefined
    return { node: n, items: [], group: moves ? { written: false, motion } : { written: false } }
  }
  const attrs: Attr[] = []
  if (name !== 'box') attrs.push(['name', word(name)])
  if (SLOT_NAMES.has(name)) attrs.push(['role', word(name)])
  if (h.id) attrs.push(['id', word(h.id)])
  if (h.classes.length) attrs.push(['class', str(h.classes.join(' '))])
  // Source attributes cannot override the node's structural discriminator or tag.
  const reservedAttrs = h.attrs.filter(([key]) => key === 'name' || key === 'role')
  attrs.push(...h.attrs.filter(([key]) => key !== 'name' && key !== 'role'))
  // An attribute written twice keeps every place it is written; the first counts, so `#id` and
  // `.class` count before `id=` and `class=`, and the clash is reported (LANG-004).
  const written = [
    ...attrs.filter(([key]) => key !== 'name' && key !== 'role'),
    ...reservedAttrs,
  ].map(([key]) => key)
  for (const key of new Set(written.filter((key, k) => written.indexOf(key) !== k)))
    say('warning', 'duplicate-attribute', at, key)
  // A length with no unit, or one it does not take, is left out and said; a size of 0 is said.
  for (const { key, code, token } of h.problems) {
    const from = origin.head.from + token.at
    const continuationLines = src.slice(origin.head.from, from).split('\n').length - 1
    if (continuationLines)
      findings.push({
        level: 'warning',
        code,
        line: at + continuationLines,
        detail: key,
        range: { from, to: from + token.t.length },
      })
    else say('warning', code, at, key)
  }
  for (const [key, v] of h.attrs)
    if ((key === 'w' || key === 'h') && v.type === 'length' && v.n === 0)
      say('warning', 'zero-size', at, key)
    else if (key === 'step' && stepValue(v) === undefined) say('warning', 'bad-value', at, key)
    else if (key === 'step-items' && stepItemsValue(v) === undefined)
      say('warning', 'bad-value', at, key)
    else if (
      key === 'step-effect' &&
      readStepEffect(v.type === 'word' || v.type === 'string' ? v.value : undefined) === undefined
    )
      say('warning', 'bad-value', at, key)
    else if (key === 'rotate' && (v.type !== 'number' || !Number.isFinite(v.n)))
      say('warning', 'bad-value', at, key)
    // A shape is a rectangle or an ellipse, with a radius of no less than 0 (LANG-041).
    else if (
      key === 'type' &&
      name === 'shape' &&
      !(
        (v.type === 'word' || v.type === 'string') &&
        (SHAPE_TYPES as readonly string[]).includes(v.value.trim())
      )
    )
      say('warning', 'bad-value', at, key)
    else if (key === 'radius' && name === 'shape' && v.type === 'length' && v.n < 0)
      say('warning', 'bad-value', at, key)
    // Only a callout has a marker: one emoji, one symbol or none; elsewhere `marker=` is kept
    // and unread. A text is drawn as 💡 and said apart, with how to write a heading (LANG-028).
    else if (key === 'marker' && name === 'callout') {
      const kind = v.type === 'word' || v.type === 'string' ? calloutMarkerKind(v.value) : undefined
      if (kind === undefined) say('warning', 'bad-value', at, key)
      else if (kind === 'text' && (v.type === 'word' || v.type === 'string'))
        say('warning', 'text-marker', at, v.value.trim())
    } else if (key === 'style') {
      if (v.type !== 'string' && v.type !== 'word') say('warning', 'bad-value', at, 'style')
      // A page break does nothing on a page that never continues: said, and kept (LYT-020).
      else
        for (const problem of [
          ...readElementStyle(v.value).problems,
          ...pageBreakProblems(v.value),
        ])
          say('warning', 'bad-value', at, `style: ${problem}`)
    } else if (key === 'dir' && (v.type !== 'word' || (v.value !== 'rtl' && v.value !== 'ltr')))
      say('warning', 'bad-value', at, key)
    else if (
      key === 'slot' &&
      ((v.type !== 'word' && v.type !== 'string') || !/^[\p{L}_][\p{L}\p{N}_-]*$/u.test(v.value))
    )
      say('warning', 'bad-value', at, key)
  // A look is written in `style`, and a line has no height (LANG-004).
  findings.push(...lookAttributeFindings(src, h, name, origin.head.from, at))
  // Unquoted text of no kind, and lists written the way they were before (LANG-036, LANG-037).
  findings.push(...valueFindings(src, h, origin.head.from, at))
  const n = node('container', attrs)
  const engine = name === 'math' ? 'tex' : name === 'diagram' ? 'mermaid' : undefined
  if (engine && attr(n, 'language') && text(n, 'language') !== engine)
    say('warning', 'bad-value', at, 'language')
  if (name === 'line') {
    const read = readKomaLine(n)
    for (const problem of [...read.problems, ...read.labelProblems])
      say('warning', 'bad-value', at, `line ${problem}`)
    // A connected end wins over the coordinates written for it (INS-010).
    if (read.overridden.length)
      findings.push({
        level: 'warning',
        code: 'line-end-overridden',
        line: at,
        detail: read.overridden.join(' '),
        range: { from: origin.head.from, to: origin.head.to },
      })
    // A point list wins over the ends, boxes and route written beside it (INS-015).
    if (read.pointsWin.length)
      findings.push({
        level: 'warning',
        code: 'line-points-overridden',
        line: at,
        detail: read.pointsWin.join(' '),
        range: { from: origin.head.from, to: origin.head.to },
      })
  }
  if (name === 'curve') {
    const read = readKomaCurve(n)
    for (const problem of [...read.problems, ...read.paintProblems])
      say('warning', 'bad-value', at, `curve ${problem}`)
  }
  if (name === 'figure' || name === 'image') {
    const resource = text(n, 'src')
    if (
      !resource &&
      (attr(n, 'src') !== undefined ||
        (origin.form === 'one' && src.slice(origin.body.from, origin.body.to).trim()))
    )
      say('warning', 'bad-value', at, `${name} src`)
  }
  if (name === 'table') {
    const resource = text(n, 'src')
    if (
      !resource &&
      (attr(n, 'src') !== undefined ||
        (origin.form === 'one' && src.slice(origin.body.from, origin.body.to).trim()))
    )
      say('warning', 'bad-value', at, 'table src')
  }
  if (reservedAttrs.length) n.authoredAttrs = reservedAttrs
  n.line = at
  n.src = { ...origin, kind: 'element' }
  return { node: n, items: [] }
}

/** What a figure's `[image]` gives the figure (LANG-034). */
export const PICTURE_ATTRIBUTES: ReadonlySet<string> = new Set(['src', 'alt', 'crop'])

export function build(box: Box, underscores: Underscores): Node {
  const kind = text(box.node, 'name')
  if (rawKomaTag(kind)) {
    const raw = box.items
      .flatMap((item) => ('lines' in item ? item.lines : []))
      .map((line) => line.replace(/\r$/, ''))
      .join('\n')
    const language = text(box.node, 'language')
    // These are the built-in readers for formula and diagram payloads. Code can use any
    // language the code renderer knows. The legacy lang= spelling is read the same way.
    const lang = kind === 'diagram' ? 'mermaid' : language
    const attrs: Attr[] = kind !== 'math' && lang ? [['lang', word(lang)]] : []
    const content = node(kind === 'math' ? 'eq' : 'pre', attrs, [raw])
    if (box.node.src)
      content.at = {
        from: box.node.src.body.from,
        to: box.node.src.body.to,
        body: { ...box.node.src.body },
      }
    box.node.children.push(content)
    return box.node
  }
  // A figure's first `[image]` is its picture (LANG-034): its `src`, `alt` and `crop` are read
  // as the figure's, and where it is written is kept for the edits that rewrite them.
  const figure = kind === 'figure'
  const picture = figure
    ? box.items.find(
        (it): it is { box: Box } => 'box' in it && text(it.box.node, 'name') === 'image',
      )
    : undefined
  if (picture?.box.node.src) {
    box.node.picture = picture.box.node.src
    // The image's picture is used; the figure's own `src`, `alt` and `crop` are said, unused.
    box.node.attrs = box.node.attrs.filter(([key]) => !PICTURE_ATTRIBUTES.has(key))
    for (const [key, value] of picture.box.node.attrs)
      if (PICTURE_ATTRIBUTES.has(key) && attr(box.node, key) === undefined)
        box.node.attrs.push([key, value])
  }
  for (const it of box.items) {
    if (it === picture) continue
    if ('box' in it) box.node.children.push(build(it.box, underscores))
    // An image has no body (LANG-034): what is written in it is kept and not drawn.
    else if (kind !== 'image')
      box.node.children.push(...parseBlocks(it.lines, it.starts, undefined, underscores))
  }
  // An image on its own is drawn as a figure with no caption (LANG-034).
  if (kind === 'image') {
    box.node.attrs = box.node.attrs.map(
      (a): Attr => (a[0] === 'name' ? ['name', word('figure')] : a),
    )
    box.node.writtenAs = 'image'
  }
  if (text(box.node, 'name') === 'figure') {
    const source = text(box.node, 'src')
    if (source) {
      const alt = text(box.node, 'alt')
      const image = node('img', [
        ['src', str(source)],
        ...(alt === undefined ? [] : [['alt', str(alt)] as Attr]),
      ])
      image.generated = 'figure-image'
      box.node.children.unshift(image)
    }
  }
  return box.node
}
