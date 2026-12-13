/**
 * Diagrams written as fenced code (DGM-001 to DGM-003, DGM-007). Like code
 * colouring, drawing is asynchronous: a deck's diagrams are drawn first
 * (`loadDiagrams`) and kept by their source, and rendering a slide only
 * looks them up. A diagram not drawn yet shows as its code. Each load bumps
 * `diagramVersion` so slides drawn before it are redrawn.
 */
import DOMPurify from 'dompurify'
import type { Document } from '../../core/model/deck'
import { fencesOf } from '../code/fence'
import { drawMermaid } from './mermaid'

/** Draws a diagram's source as SVG; `id` is unique to this drawing. */
type Draw = (source: string, id: string) => Promise<string>

/** How each kind of diagram is drawn, by the language name of its fence (DGM-007). */
const DRAWERS: Record<string, Draw> = {
  mermaid: drawMermaid,
}

export const isDiagramKind = (language: string) => Object.hasOwn(DRAWERS, language)

export interface DiagramSource {
  kind: string
  source: string
}

/** A drawn diagram: its clean SVG, or why it could not be drawn. */
export type Drawn = { svg: string } | { error: string }

const drawn = new Map<string, Drawn>()
const keyOf = ({ kind, source }: DiagramSource) => `${kind}\n${source}`
let version = 0
let count = 0
let queue: Promise<void> = Promise.resolve()

/** Changes whenever more diagrams are drawn than before. */
export const diagramVersion = () => version

const listeners = new Set<() => void>()

/** The drawing of `source`, once `loadDiagrams` has drawn it. */
export const diagramFor = (kind: string, source: string): Drawn | undefined =>
  drawn.get(keyOf({ kind, source }))

/** Every diagram fence in the deck, in order, each once. */
function diagramSources(deck: Document): DiagramSource[] {
  const found = new Map<string, DiagramSource>()
  for (const { language, body } of fencesOf(deck)) {
    if (!isDiagramKind(language)) continue
    const diagram = { kind: language, source: body }
    found.set(keyOf(diagram), diagram)
  }
  return [...found.values()]
}

/**
 * Draws the deck's diagrams that are not drawn yet, one at a time, and lets
 * go of drawings the deck no longer has. Diagram libraries load only here,
 * so a deck without diagrams never loads them (DGM-002).
 */
export function loadDiagrams(deck: Document): Promise<void> {
  const wanted = diagramSources(deck)
  queue = queue.then(async () => {
    const keys = new Set(wanted.map(keyOf))
    for (const key of drawn.keys()) if (!keys.has(key)) drawn.delete(key)
    const missing = wanted.filter((diagram) => !drawn.has(keyOf(diagram)))
    for (const diagram of missing) drawn.set(keyOf(diagram), await drawOne(diagram))
    if (missing.length === 0) return
    version++
    for (const listener of listeners) listener()
  })
  return queue
}

/**
 * Draws `source` on its own, apart from the deck's drawings, as a diagram's editor previews what
 * is written before it is applied (DGM-008). It loads the diagram library as a deck's drawing does.
 */
export const drawDiagram = (diagram: DiagramSource): Promise<Drawn> => drawOne(diagram)

async function drawOne({ kind, source }: DiagramSource): Promise<Drawn> {
  try {
    const draw = DRAWERS[kind] as Draw
    return { svg: cleanSvg(await draw(source, `koma-diagram-${++count}`)) }
  } catch (error) {
    return { error: error instanceof Error ? error.message : String(error) }
  }
}

/** A `url(…)` in a style that points outside the drawing. */
const OUTSIDE_URL = /url\(\s*(?!['"]?#)/i

/**
 * A drawn diagram made safe to show in anyone's deck (DGM-003, ADR-0008):
 * no scripts, event attributes, style sheets or embedded HTML, links only to
 * web and mail addresses, and nothing else that fetches from outside it.
 */
export function cleanSvg(svg: string): string {
  const fragment = DOMPurify.sanitize(svg, {
    USE_PROFILES: { svg: true, svgFilters: true },
    FORBID_TAGS: ['style', 'foreignObject', 'image', 'use'],
    RETURN_DOM_FRAGMENT: true,
  })
  // What cannot be sanitized is not shown.
  if (!fragment) return ''
  for (const element of fragment.querySelectorAll('*')) {
    for (const name of ['href', 'xlink:href']) {
      const value = element.getAttribute(name)
      if (value === null) continue
      const allowed = element.tagName.toLowerCase() === 'a' ? /^(?:https?:|mailto:|#)/i : /^#/
      if (!allowed.test(value.trim())) element.removeAttribute(name)
    }
    const style = element.getAttribute('style')
    if (style !== null) {
      const kept = style
        .split(';')
        .filter((declaration) => !OUTSIDE_URL.test(declaration))
        .map((declaration) => declaration.trim())
        .filter((declaration) => declaration !== '')
        .join('; ')
      if (kept) element.setAttribute('style', kept)
      else element.removeAttribute('style')
    }
  }
  const holder = document.createElement('div')
  holder.append(fragment)
  return holder.innerHTML
}
