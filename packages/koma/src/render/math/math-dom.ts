import { isMathFont, type MathFont } from '../../core/lang/css/theme-settings'
import { mathSource } from './math'
import {
  type MathDrawing,
  type MathIssue,
  type MathLook,
  MathOutputError,
  type MathRenderer,
  mathLookKey,
  mathLookOf,
  mathProfileKey,
} from './math-engine'
import { drawMath, mathRendererFor } from './math-renderer'

export interface MathBatch {
  readonly issues: readonly MathIssue[]
  readonly cancelled: boolean
}
type Root = HTMLElement | DocumentFragment
interface Lease {
  active: boolean
  stop(): void
}
const leases = new WeakMap<Root, Lease>()
const drawnBy = new WeakMap<HTMLElement, MathRenderer>()
const selector = '[data-math-tex][data-math-display][data-math-profile]'

/** A computed `font-family`: serif when it names the serif generic or a serif face first. */
function faceOf(family: string): MathLook['face'] {
  for (const raw of family.split(',')) {
    const name = raw
      .trim()
      .replace(/^["']|["']$/g, '')
      .toLowerCase()
    if (name === 'serif' || /\b(?:serif|mincho|times|georgia|garamond)\b/.test(name))
      if (!/\bsans\b/.test(name)) return 'serif'
    if (name === 'sans-serif' || name === 'system-ui' || /\bsans\b|gothic/.test(name)) return 'sans'
  }
  return 'sans'
}

/**
 * The text a formula is drawn in (RND-003), from the text around it as the page draws it: bold
 * from 600 up, and its kind of face. A detached copy keeps the look its page gave it.
 */
function mathLookAt(target: HTMLElement): MathLook | undefined {
  const given = target.dataset.mathLookGiven
  if (given !== undefined) return mathLookOf(given)
  const around = target.parentElement ?? target
  if (!target.isConnected || typeof getComputedStyle !== 'function') return undefined
  const style = getComputedStyle(around)
  const weight = Number.parseInt(style.fontWeight, 10)
  return { bold: weight >= 600, face: faceOf(style.fontFamily) }
}

/** A math font's name as `--math-font` and a theme's `mathFont` write it, else undefined. */
export const mathFontOf = (value: string | undefined): MathFont | undefined => {
  const word = value?.trim().toLowerCase()
  return isMathFont(word) ? word : undefined
}

/**
 * The font a formula is drawn in when an element around it chooses one (RND-003): its computed
 * `--math-font`, which the innermost element writing it, or a theme class, gives. Unset where
 * none does, for the view's own font. A detached copy keeps the font its page gave it.
 */
function mathFontAt(target: HTMLElement): MathFont | undefined {
  const given = target.dataset.mathFontGiven
  if (given !== undefined) return mathFontOf(given)
  if (!target.isConnected || typeof getComputedStyle !== 'function') return undefined
  return mathFontOf(getComputedStyle(target).getPropertyValue('--math-font'))
}

/**
 * Copy the looks a connected copy of `into` reads onto `into`, formula by formula, so a
 * detached snapshot draws its formulas as the page does.
 */
export function stampMathLooks(from: Root, into: Root): void {
  const read = [...from.querySelectorAll<HTMLElement>(selector)]
  const written = [...into.querySelectorAll<HTMLElement>(selector)]
  if (read.length !== written.length) return
  for (const [index, target] of written.entries()) {
    const source = read[index]
    const look = source && mathLookAt(source)
    if (look) target.dataset.mathLookGiven = mathLookKey(look)
    const font = source && mathFontAt(source)
    if (font) target.dataset.mathFontGiven = font
  }
}

/** Invalidate an old view even when its next source or DOM happens to be identical. */
export function cancelMath(root: Root): void {
  leases.get(root)?.stop()
}

/** One formula as `typesetMath` found it, and what draws it. */
interface Capture {
  readonly target: HTMLElement
  readonly tex: string
  readonly look: MathLook | undefined
  readonly drawer: MathRenderer
  readonly encoded: string | undefined
  readonly sourceError: string | undefined
  readonly display: boolean
  readonly profile: string | undefined
  invalid: boolean
}

/** Why a drawing cannot be shown in a view, or undefined when its SVG can. */
function issueOf(drawing: MathDrawing | Error): string | undefined {
  if (drawing instanceof Error) return drawing.message
  if (drawing.error) return drawing.error
  if (drawing.format !== 'svg') return 'Math output format is not supported by this view'
  return undefined
}

/** Whether a formula was moved, removed or rewritten since it was captured. */
function isStale(root: Root, connected: boolean, capture: Capture): boolean {
  const { target } = capture
  return (
    capture.invalid ||
    !root.contains(target) ||
    (connected && !target.isConnected) ||
    target.dataset.mathTex !== capture.encoded ||
    (target.dataset.mathDisplay === 'block') !== capture.display ||
    target.dataset.mathProfile !== capture.profile
  )
}

/** Whether a formula already shows this drawing, from this renderer, for this view. */
function isDrawn(capture: Capture, profile: string, readyKey: string): boolean {
  const { target } = capture
  return (
    capture.profile === profile &&
    drawnBy.get(target) === capture.drawer &&
    target.dataset.mathStatus === 'ready' &&
    target.dataset.mathReady === readyKey
  )
}

/** The drawing the renderer has made already for a formula, so it is shown without waiting. */
function peekDrawn({ sourceError, drawer, tex, display, look }: Capture) {
  return sourceError ? undefined : drawer.peek?.({ tex, display, look })
}

/** Call after drawing a view, and cancel on disposal. Every call owns its own DOM snapshot. */
export async function typesetMath(
  root: Root,
  options: {
    renderer?: MathRenderer | undefined
    signal?: AbortSignal | undefined
    current?: () => boolean
  } = {},
): Promise<MathBatch> {
  cancelMath(root)
  const renderer = options.renderer ?? drawMath
  const profile = mathProfileKey(renderer.profile)
  const connected = root.isConnected
  const captures = [...root.querySelectorAll<HTMLElement>(selector)].map((target): Capture => {
    let tex = target.textContent ?? '',
      sourceError: string | undefined
    try {
      tex = mathSource(target)
    } catch {
      sourceError = 'Invalid math source marker'
    }
    const look = mathLookAt(target)
    const font = mathFontAt(target)
    // What the drawing was made for, which an export reads to draw it again.
    if (look) target.dataset.mathLook = mathLookKey(look)
    else delete target.dataset.mathLook
    if (font) target.dataset.mathFont = font
    else delete target.dataset.mathFont
    return {
      target,
      tex,
      look,
      // An element's own font draws its formulas; the view's draws the rest (RND-003).
      drawer: font ? mathRendererFor(font) : renderer,
      encoded: target.dataset.mathTex,
      sourceError,
      display: target.dataset.mathDisplay === 'block',
      profile: target.dataset.mathProfile,
      invalid: false,
    }
  })
  if (!captures.length)
    return { issues: [], cancelled: !!options.signal?.aborted || !(options.current?.() ?? true) }
  const ancestors = new Map<Node, typeof captures>()
  for (const capture of captures) {
    const nodes: Node[] = [...capture.target.childNodes]
    for (let at: Node | null = capture.target; at; at = at.parentNode) {
      nodes.push(at)
      if (at === root) break
    }
    for (const node of nodes) {
      const list = ancestors.get(node) ?? []
      list.push(capture)
      ancestors.set(node, list)
    }
  }
  const records = (changes: MutationRecord[]) => {
    for (const change of changes) {
      if (change.type === 'attributes') {
        for (const capture of captures) if (capture.target === change.target) capture.invalid = true
      } else {
        for (const removed of change.removedNodes)
          for (const capture of ancestors.get(removed) ?? []) capture.invalid = true
      }
    }
  }
  const observer = new MutationObserver(records)
  observer.observe(root, {
    subtree: true,
    childList: true,
    attributes: true,
    attributeFilter: ['data-math-tex', 'data-math-display', 'data-math-profile'],
  })
  const cancelledToken = Symbol('cancelled math view')
  let release = () => {}
  const stopped = new Promise<typeof cancelledToken>((resolve) => {
    release = () => resolve(cancelledToken)
  })
  const abort = () => lease.stop()
  const lease: Lease = {
    active: true,
    stop() {
      lease.active = false
      observer.disconnect()
      options.signal?.removeEventListener('abort', abort)
      release()
    },
  }
  leases.set(root, lease)
  options.signal?.addEventListener('abort', abort, { once: true })
  if (options.signal?.aborted) lease.stop()
  const current = () => lease.active && !options.signal?.aborted && (options.current?.() ?? true)
  const issues: MathIssue[] = []
  let cancelled = false
  /** Checks what an engine gave and writes it in, unless the formula changed meanwhile. */
  const settle = (capture: Capture, readyKey: string, drawing: MathDrawing | Error) => {
    const { target, tex, drawer } = capture
    const detail = issueOf(drawing)
    // Drain queued records too: removing and reinserting a node in one task is still stale.
    records(observer.takeRecords())
    if (!current() || isStale(root, connected, capture)) {
      cancelled = true
      return
    }
    if (detail !== undefined) {
      target.textContent = tex
      target.dataset.mathStatus = 'error'
      target.title = detail
      target.setAttribute('aria-invalid', 'true')
      target.setAttribute('aria-description', detail)
      delete target.dataset.mathReady
      issues.push({ tex, detail })
    } else if (!(drawing instanceof Error)) {
      target.innerHTML = drawing.markup
      target.dataset.mathStatus = 'ready'
      target.dataset.mathReady = readyKey
      target.removeAttribute('title')
      target.removeAttribute('aria-invalid')
      target.removeAttribute('aria-description')
      drawnBy.set(target, drawer)
      target.querySelector('svg')?.setAttribute('aria-hidden', 'true')
    }
    // No user code runs while inserting validated SVG: these records are our own writes.
    target.removeAttribute('aria-busy')
    target.setAttribute('aria-label', tex)
    observer.takeRecords()
  }
  // Formulas the renderer has drawn already are written in now, before this call returns, so a
  // view drawn in this task shows them in its first frame rather than their TeX (PRS-002).
  const waiting: { capture: Capture; readyKey: string }[] = []
  try {
    for (const capture of captures) {
      const { tex, display, look, drawer } = capture
      if (!current()) {
        cancelled = true
        continue
      }
      const readyKey = JSON.stringify([
        tex,
        display,
        profile,
        mathLookKey(look),
        mathProfileKey(drawer.profile),
      ])
      if (isDrawn(capture, profile, readyKey)) continue
      const drawn = capture.profile === profile ? peekDrawn(capture) : undefined
      if (drawn) settle(capture, readyKey, drawn)
      else waiting.push({ capture, readyKey })
    }
    await Promise.all(
      waiting.map(async ({ capture, readyKey }) => {
        const { tex, display, look, drawer } = capture
        if (!current()) {
          cancelled = true
          return
        }
        let drawing: MathDrawing | Error
        try {
          if (capture.sourceError) throw new Error(capture.sourceError)
          if (capture.profile !== profile) throw new Error('Math profile does not match this view')
          const result = await Promise.race([drawer({ tex, display, look }, { current }), stopped])
          if (result === cancelledToken) {
            cancelled = true
            return
          }
          drawing = result
        } catch (error) {
          drawing = error instanceof Error ? error : new Error(String(error))
        }
        settle(capture, readyKey, drawing)
      }),
    )
    records(observer.takeRecords())
    if (captures.some((capture) => isStale(root, connected, capture))) cancelled = true
    return { issues, cancelled: cancelled || !current() }
  } finally {
    lease.stop()
    if (leases.get(root) === lease) leases.delete(root)
  }
}

/** Export barrier: never serialize or print a pending, stale or failed formula snapshot. */
export async function requireMath(
  root: Root,
  options: Parameters<typeof typesetMath>[1] = {},
): Promise<void> {
  const result = await typesetMath(root, options)
  if (result.cancelled) throw new Error('Math output snapshot was cancelled')
  if (result.issues.length) throw new MathOutputError(result.issues)
}
