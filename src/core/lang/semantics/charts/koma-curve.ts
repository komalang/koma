/**
 * A curve drawn from a formula (LANG-031): `[curve f="…" x=… y=… w=… h=… arrow=end:]`. `t` runs
 * from the left of the box to its right across the domain; the formula's value is placed between the box's
 * bottom and top by `range` ("−1 1" when not written), fixed rather than fitted, so amplitudes
 * read off the drawing.
 */

import { readElementStyle } from '../../css/element-style'
import { attr, type Node, text } from '../../tree'
import {
  compileFormula,
  type Definitions,
  type FormulaProblem,
  type FunctionDefinition,
  reachedDefinitions,
  type WrittenFunctions,
} from './formula'

/** The values the box's bottom and top stand for when `range` is not written. */
export const DEFAULT_RANGE: readonly [number, number] = [-1, 1]

/** The input values at the box's left and right when domain is absent. */
export const DEFAULT_DOMAIN: readonly [number, number] = [0, 1]

/** Split two constant expressions at top-level whitespace. Parentheses may contain whitespace. */
export function domainExpressions(written: string): [string, string] | undefined {
  const source = written.trim()
  const expressions: string[] = []
  let start = 0
  let depth = 0
  for (let index = 0; index < source.length; index++) {
    const current = source[index]
    if (current === '(') depth++
    else if (current === ')') {
      if (--depth < 0) return undefined
    } else if (current && /\s/.test(current) && depth === 0) {
      if (index > start) expressions.push(source.slice(start, index))
      start = index + 1
    }
  }
  if (depth !== 0) return undefined
  expressions.push(source.slice(start))
  const [left, right] = expressions
  return expressions.length === 2 && left && right ? [left, right] : undefined
}

export function readDomain(written: string | undefined): [number, number] | undefined {
  if (written === undefined) return [...DEFAULT_DOMAIN]
  const terms = domainExpressions(written)
  if (!terms) return undefined
  const left = compileFormula(terms[0], {}, [])
  const right = compileFormula(terms[1], {}, [])
  if (!('fn' in left) || !('fn' in right)) return undefined
  const low = left.fn(0)
  const high = right.fn(0)
  return Number.isFinite(low) && Number.isFinite(high) && low !== high ? [low, high] : undefined
}

/** The most points a curve is drawn through, however wide its box. */
export const MAX_SAMPLES = 2000

/** A curve's height as a share of its width when it has no `h`. */
export const DEFAULT_HEIGHT_SHARE = 0.25

/**
 * `range` as its two values, bottom then top, or undefined when it is not two different finite
 * values. Each end is a constant expression, as an end of `domain` is (LANG-031, LANG-037).
 */
export function readRange(written: string | undefined): [number, number] | undefined {
  if (written === undefined) return [...DEFAULT_RANGE]
  return readDomain(written)
}

/**
 * The area under a curve (LANG-031): its colour as CSS draws it, its own opacity, and the
 * value of the horizontal line that closes it.
 */
export interface CurveFill {
  color: string
  opacity?: number
  baseline: number
}

/** What a curve element says, read without its deck's functions. */
export interface KomaCurve {
  f: string
  domain: [number, number]
  range: [number, number]
  arrow: 'none' | 'start' | 'end' | 'both'
  /** The area under it, when `fill` is written and it and its companions can be read. */
  fill?: CurveFill
  /** `stroke=none`: the fill alone, with no line and no heads. */
  stroke?: false
}

/** An attribute as written text: a number in its plain form, a word or a string as it is. */
function writtenText(node: Node, key: string): string | undefined {
  const value = attr(node, key)
  if (value === undefined) return undefined
  if (value.type === 'number') return value.written ?? String(value.n)
  return text(node, key) ?? ''
}

/** The colour roles a fill may name, and the variable each is (THM-026). */
const FILL_ROLES: Readonly<Record<string, string>> = {
  primary: 'var(--koma-primary)',
  secondary: 'var(--koma-secondary)',
}

/** Words every CSS property takes, which name no colour of their own. */
const CSS_WIDE = new Set(['inherit', 'initial', 'unset', 'revert', 'revert-layer'])

/**
 * A fill's colour as CSS draws it (LANG-031): a colour role, or a CSS colour (a name, `#rgb`,
 * `#rrggbbaa`, `rgb()`/`rgba()`, `hsl()` …), or undefined when it is none of these.
 */
function readFillColour(written: string | undefined): string | undefined {
  const value = written?.trim() ?? ''
  if (!value) return undefined
  const role = FILL_ROLES[value.toLowerCase()]
  if (role) return role
  if (CSS_WIDE.has(value.toLowerCase()) || /[;{}<>"\\]|var\(/iu.test(value)) return undefined
  return readElementStyle(`color: ${value}`).problems.length ? undefined : value
}

/**
 * Where a fill is closed (LANG-031): at `baseline` as written, else at 0 when 0 is inside
 * `range`, else at the range's bottom; undefined when the written value is not a finite constant.
 */
function readBaseline(
  written: string | undefined,
  [low, high]: readonly [number, number],
): number | undefined {
  if (written === undefined) return Math.min(low, high) <= 0 && 0 <= Math.max(low, high) ? 0 : low
  if (!written.trim()) return undefined
  const compiled = compileFormula(written, {}, [])
  if (!('fn' in compiled)) return undefined
  const value = compiled.fn(0)
  return Number.isFinite(value) ? value : undefined
}

/** `fill-opacity` as a number from 0 to 1, or undefined when it is not one. */
function readOpacity(written: string): number | undefined {
  if (!/^\s*(?:\d+(?:\.\d*)?|\.\d+)\s*$/u.test(written)) return undefined
  const value = Number(written)
  return value >= 0 && value <= 1 ? value : undefined
}

/**
 * A curve's fill and stroke (LANG-031), with the attributes that cannot be read, by name. A fill
 * any of whose attributes cannot be read is not drawn; the curve itself still is.
 */
function readPaint(
  node: Node,
  range: readonly [number, number],
): { fill?: CurveFill; stroke?: false; problems: string[] } {
  const problems: string[] = []
  const stroke = writtenText(node, 'stroke')?.trim()
  if (stroke !== undefined && stroke !== 'none') problems.push('stroke')
  const paint = stroke === 'none' ? { stroke: false as const } : {}
  const written = writtenText(node, 'fill')
  const color = written === undefined ? undefined : readFillColour(written)
  if (written !== undefined && !color) problems.push('fill')
  const opacityWritten = writtenText(node, 'fill-opacity')
  const opacity = opacityWritten === undefined ? undefined : readOpacity(opacityWritten)
  if (opacityWritten !== undefined && opacity === undefined) problems.push('fill-opacity')
  const baseline = readBaseline(writtenText(node, 'baseline'), range)
  if (baseline === undefined) problems.push('baseline')
  if (!color || baseline === undefined || problems.some((p) => p !== 'stroke'))
    return { ...paint, problems }
  return {
    ...paint,
    fill: { color, ...(opacity === undefined ? {} : { opacity }), baseline },
    problems,
  }
}

/**
 * A curve's attributes (LANG-031): its formula `f`, its `range`, its `arrow` and its fill, and the
 * ones that cannot be read, by name. The formula itself is checked against the deck's functions by
 * `curveFormula`.
 */
export function readKomaCurve(node: Node): {
  curve: KomaCurve
  problems: string[]
  /** Fill and stroke attributes that cannot be read: reported, the curve drawn without them. */
  paintProblems: string[]
} {
  const problems: string[] = []
  const written = attr(node, 'f')
  const f = written?.type === 'number' ? String(written.n) : text(node, 'f')
  if (f === undefined || !f.trim()) problems.push('f')
  const range =
    attr(node, 'range') === undefined ? [...DEFAULT_RANGE] : readRange(text(node, 'range') ?? '')
  if (!range) problems.push('range')
  const domain =
    attr(node, 'domain') === undefined
      ? [...DEFAULT_DOMAIN]
      : readDomain(text(node, 'domain') ?? '')
  if (!domain) problems.push('domain')
  const arrow = text(node, 'arrow')
  if (attr(node, 'arrow') !== undefined && arrow !== 'start' && arrow !== 'end' && arrow !== 'both')
    problems.push('arrow')
  const drawnRange = (range ?? [...DEFAULT_RANGE]) as [number, number]
  const paint = readPaint(node, drawnRange)
  return {
    curve: {
      f: f ?? '',
      domain: (domain ?? [...DEFAULT_DOMAIN]) as [number, number],
      range: drawnRange,
      arrow: arrow === 'start' || arrow === 'end' || arrow === 'both' ? arrow : 'none',
      ...(paint.fill ? { fill: paint.fill } : {}),
      ...(paint.stroke === false ? { stroke: false as const } : {}),
    },
    problems,
    paintProblems: paint.problems,
  }
}

const BINDING = /^\s*([A-Za-z][A-Za-z0-9_]*)\s*->\s*/

/** A curve formula accepts a local binding, or x and legacy t as aliases for the input. */
export function curveFormula(
  f: string,
  definitions: Definitions,
): { fn: (value: number) => number } | { problem: FormulaProblem } {
  const variable = BINDING.exec(f)?.[1]
  if (variable === 'pi' || variable === 'e')
    return {
      problem: {
        kind: 'syntax',
        message: `constant cannot be the curve input: ${variable}`,
      },
    }
  return compileFormula(f.replace(BINDING, ''), definitions, variable ? [variable] : ['x', 't'])
}

/**
 * What a drawn curve carries so the page can draw it again at the size it is drawn (LANG-031):
 * its formula and the definitions it reaches, as written.
 */
export function curveProgram(
  f: string,
  definitions: Definitions,
): { f: string; d: WrittenFunctions } {
  const d: Record<string, string> = {}
  for (const name of reachedDefinitions(f.replace(BINDING, ''), definitions)) {
    const definition = definitions[name] as FunctionDefinition
    d[`${name}(${definition.params.join(', ')})`] = definition.source
  }
  return { f, d }
}

/** A point in logical px from the box's top left. */
export type CurvePoint = readonly [number, number]

/**
 * The curve's points, `w` by `h` from the box's top left, in runs: a value that is not a finite
 * number breaks the curve, so it goes on as a new run (LANG-031). About one point a pixel across,
 * at least two, at most `MAX_SAMPLES`.
 */
export function sampleCurve(
  fn: (t: number) => number,
  w: number,
  h: number,
  [low, high]: readonly [number, number],
  [left, right]: readonly [number, number] = DEFAULT_DOMAIN,
): CurvePoint[][] {
  const count = Math.min(MAX_SAMPLES, Math.max(2, Math.ceil(Math.max(w, 0)) + 1))
  // Far past the box, a value is drawn as a break rather than a line out of sight.
  const limit = 1000 * Math.max(h, w, 1)
  const runs: CurvePoint[][] = []
  let run: CurvePoint[] = []
  for (let i = 0; i < count; i++) {
    const t = i / (count - 1)
    const v = fn((1 - t) * left + t * right)
    const y = ((high - v) / (high - low)) * h
    if (!Number.isFinite(y) || Math.abs(y) > limit) {
      if (run.length) runs.push(run)
      run = []
      continue
    }
    run.push([t * w, y])
  }
  if (run.length) runs.push(run)
  return runs
}

/** Where a fill's baseline is drawn, in px from the top of a box `h` high spanning `range`. */
export const baselineY = (baseline: number, [low, high]: readonly [number, number], h: number) =>
  ((high - baseline) / (high - low)) * h

/**
 * The area between a curve's runs and its baseline (LANG-031): each run of two or more points,
 * closed by the baseline below (or above) its first and last points.
 */
export function fillRings(runs: readonly (readonly CurvePoint[])[], y: number): CurvePoint[][] {
  return runs
    .filter((run) => run.length > 1)
    .map((run) => [[(run[0] as CurvePoint)[0], y], ...run, [(run.at(-1) as CurvePoint)[0], y]])
}

/**
 * Where a theme's functions travel with its layouts, which reach everything that reads a deck by
 * its theme. Not a layout: no layout name starts with `@`.
 */
export const THEME_FUNCTIONS = '@functions'

/** The functions a theme defines, as it writes them, from its layouts. */
export function themeFunctionsOf(layouts: unknown): WrittenFunctions {
  const held =
    layouts && typeof layouts === 'object' && Object.hasOwn(layouts, THEME_FUNCTIONS)
      ? (layouts as Record<string, unknown>)[THEME_FUNCTIONS]
      : undefined
  if (!held || typeof held !== 'object') return {}
  return Object.fromEntries(
    Object.entries(held).filter((entry): entry is [string, string] => typeof entry[1] === 'string'),
  )
}

/**
 * The functions `functions:` writes (LANG-031), as their heads and bodies, or undefined when it
 * is not a mapping of heads to formulas. A number is a formula too.
 */
export function writtenFunctions(value: unknown): Record<string, string> | undefined {
  if (!(value instanceof Map)) return undefined
  const written: Record<string, string> = {}
  for (const [head, body] of value) {
    if (typeof head !== 'string') return undefined
    if (typeof body === 'number' && Number.isFinite(body)) written[head] = String(body)
    else if (typeof body === 'string') written[head] = body
    else return undefined
  }
  return written
}

/** What a resolved curve is drawn from: its formula as a function, and what it carries. */
export interface CurveProgram {
  fn: (t: number) => number
  program: { f: string; d: WrittenFunctions }
}

const programs = new WeakMap<Node, CurveProgram>()

/** The formula of a curve the deck has resolved, if it can be drawn. */
export const curveProgramOf = (node: Node): CurveProgram | undefined => programs.get(node)

/** Keeps a resolved curve's formula for whatever draws it. */
export const keepCurveProgram = (node: Node, program: CurveProgram) => programs.set(node, program)
