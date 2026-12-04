/** Parse a CSS time (THM-031), in milliseconds. Unreadable or negative values use the default. */
export function motionDuration(value: string, fallback: number): number {
  const match = /^(\d+(?:\.\d+)?|\.\d+)(ms|s)$/u.exec(value.trim())
  if (!match) return fallback
  const milliseconds = Number(match[1]) * (match[2] === 's' ? 1000 : 1)
  return Number.isFinite(milliseconds) ? milliseconds : fallback
}

export type MotionDirection = 'forward' | 'backward'
export type VisiblePageMotion = 'fade' | 'push'

export const isImmediatePageKey = (key: string) => key === 'Home' || key === 'End'

/** The page has the only moving capture. All controls continue to receive input. */
export const pageTurnCss = `
:root[data-koma-turn] { view-transition-name: none; }
[data-koma-turn-page] { view-transition-name: koma-turned-page; }
::view-transition { pointer-events: none; }
::view-transition-group(koma-turned-page) { animation-duration: var(--_koma-turn-duration, 400ms); }
:root[data-koma-turn="fade"]::view-transition-old(koma-turned-page),
:root[data-koma-turn="fade"]::view-transition-new(koma-turned-page) { animation-timing-function: linear; }
:root[data-koma-turn="push-forward"]::view-transition-old(koma-turned-page) { animation: koma-push-left-out var(--_koma-turn-duration) ease-out both; }
:root[data-koma-turn="push-forward"]::view-transition-new(koma-turned-page) { animation: koma-push-right-in var(--_koma-turn-duration) ease-out both; }
:root[data-koma-turn="push-backward"]::view-transition-old(koma-turned-page) { animation: koma-push-right-out var(--_koma-turn-duration) ease-out both; }
:root[data-koma-turn="push-backward"]::view-transition-new(koma-turned-page) { animation: koma-push-left-in var(--_koma-turn-duration) ease-out both; }
::view-transition-image-pair(koma-turned-page) { overflow: clip; }
@keyframes koma-push-left-out { to { transform: translateX(-100%); } }
@keyframes koma-push-right-out { to { transform: translateX(100%); } }
@keyframes koma-push-right-in { from { transform: translateX(100%); } }
@keyframes koma-push-left-in { from { transform: translateX(-100%); } }
`

/**
 * A single turn at a time. Finishing it also commits its update when the browser has not yet
 * called it; late callbacks cannot overwrite a later key press (PRS-010).
 */
export function createPageTurn(
  doc: Document,
  slide: () => HTMLElement | undefined,
  duration: typeof motionDuration,
) {
  const root = doc.documentElement
  const screen = doc.defaultView
  let active: { transition: ViewTransition; update: () => void; clear: () => void } | undefined
  const finish = () => {
    if (!active) return
    const turn = active
    active = undefined
    turn.transition.skipTransition()
    turn.update()
    turn.clear()
  }
  const turn = (
    effect: VisiblePageMotion | undefined,
    direction: MotionDirection,
    apply: () => void,
  ) => {
    finish()
    const before = slide()
    if (
      !effect ||
      !before ||
      !screen ||
      typeof doc.startViewTransition !== 'function' ||
      screen.matchMedia('(prefers-reduced-motion: reduce)').matches
    ) {
      apply()
      return
    }
    let called = false
    let after: HTMLElement | undefined
    const update = () => {
      if (called) return
      called = true
      apply()
      after = slide()
      if (!after) return
      const time = duration(
        screen.getComputedStyle(after).getPropertyValue('--koma-transition-duration'),
        400,
      )
      root.style.setProperty('--_koma-turn-duration', `${time}ms`)
      if (time === 0) active?.transition.skipTransition()
      after.setAttribute('data-koma-turn-page', '')
    }
    const clear = () => {
      delete root.dataset.komaTurn
      root.style.removeProperty('--_koma-turn-duration')
      before.removeAttribute('data-koma-turn-page')
      after?.removeAttribute('data-koma-turn-page')
    }
    root.dataset.komaTurn = effect === 'fade' ? effect : `push-${direction}`
    before.setAttribute('data-koma-turn-page', '')
    try {
      const transition = doc.startViewTransition(update)
      void transition.ready.catch(() => undefined)
      const completed = () => {
        if (active?.transition !== transition) return
        active = undefined
        clear()
      }
      active = { transition, update, clear }
      void transition.finished.then(completed, completed)
    } catch {
      clear()
      update()
      clear()
    }
  }
  return { turn, finish }
}

/** A turn is attached to the boundary; backwards crosses the same boundary in reverse. */
export function pageMotionAt(
  from: number,
  to: number,
  effectAt: (index: number) => string | undefined,
): VisiblePageMotion | undefined {
  if (Math.abs(to - from) !== 1) return undefined
  const effect = effectAt(Math.max(from, to))
  return effect === 'fade' || effect === 'push' ? effect : undefined
}

/** Animate only the outermost elements that have just entered (LANG-045, PRS-010). */
export function animateEntrances(
  page: HTMLElement,
  previous: number,
  current: number,
): Animation[] {
  const window = page.ownerDocument.defaultView
  if (
    !window ||
    current <= previous ||
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  )
    return []
  const animations: Animation[] = []
  for (const element of page.querySelectorAll<HTMLElement>('[data-step-effect]')) {
    const group = Number(element.dataset.step)
    if (group <= previous || group > current || typeof element.animate !== 'function') continue
    const animation = animateEntrance(element, element.dataset.stepEffect)
    if (animation) animations.push(animation)
  }
  return animations
}

export function animateEntrance(
  element: HTMLElement,
  effect: string | undefined,
): Animation | undefined {
  const window = element.ownerDocument.defaultView
  if (
    !window ||
    typeof element.animate !== 'function' ||
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  )
    return undefined
  const frames =
    effect === 'fade'
      ? [{ filter: 'opacity(0)' }, { filter: 'opacity(1)' }]
      : effect === 'rise'
        ? [{ clipPath: 'inset(100% 0 0 0)' }, { clipPath: 'inset(0)' }]
        : undefined
  if (!frames) return undefined
  const style = window.getComputedStyle(element)
  const duration = motionDuration(style.getPropertyValue('--koma-step-duration'), 250)
  if (duration <= 0) return undefined
  // A separate cutout leaves the author's clip (including its own animation) active.
  if (effect === 'rise' && cssMayClip(style)) return riseWithExistingClip(element, duration)
  return element.animate(frames, {
    duration,
    easing: effect === 'fade' ? 'linear' : 'ease-out',
    ...(effect === 'fade' ? { composite: 'add' } : {}),
  })
}

function cssMayClip(style: CSSStyleDeclaration): boolean {
  if (style.clipPath && style.clipPath !== 'none') return true
  if ((style.animationName ?? '').split(',').some((name) => name.trim() && name.trim() !== 'none'))
    return true
  return (
    (style.transitionProperty ?? '')
      .split(',')
      .some((property) => ['all', 'clip-path'].includes(property.trim())) &&
    (style.transitionDuration ?? '').split(',').some((time) => motionDuration(time, 0) > 0)
  )
}

let riseIds = 0

/** Intersect the element's already-painted content with a rising viewport, without replacing its clip. */
function riseWithExistingClip(element: HTMLElement, duration: number): Animation {
  const doc = element.ownerDocument
  const screen = doc.defaultView
  if (!screen) throw Error('A rendered element has no window')
  const svg = 'http://www.w3.org/2000/svg'
  const holder = doc.createElementNS(svg, 'svg')
  holder.setAttribute('aria-hidden', 'true')
  holder.style.cssText = 'position:absolute;width:0;height:0;pointer-events:none'
  const filter = doc.createElementNS(svg, 'filter')
  do filter.id = `koma-rise-clip-${++riseIds}`
  while (doc.getElementById(filter.id))
  filter.setAttribute('x', '0')
  filter.setAttribute('y', '0')
  filter.setAttribute('width', '1')
  filter.setAttribute('height', '1')
  filter.setAttribute('primitiveUnits', 'objectBoundingBox')
  const windowMask = doc.createElementNS(svg, 'feFlood')
  windowMask.setAttribute('x', '0')
  windowMask.setAttribute('y', '1')
  windowMask.setAttribute('width', '1')
  windowMask.setAttribute('height', '0')
  windowMask.setAttribute('flood-color', 'white')
  windowMask.setAttribute('result', 'koma-window')
  const cut = doc.createElementNS(svg, 'feComposite')
  cut.setAttribute('in', 'SourceGraphic')
  cut.setAttribute('in2', 'koma-window')
  cut.setAttribute('operator', 'in')
  filter.append(windowMask, cut)
  holder.append(filter)
  const root = element.getRootNode()
  ;(root instanceof ShadowRoot ? root : doc.body).append(holder)
  const value = `url("#${filter.id}")`
  const animation = element.animate([{ filter: value }, { filter: value }], {
    duration,
    easing: 'ease-out',
    composite: 'add',
  })
  let pending = 0
  const tick = () => {
    const progress = animation.effect?.getComputedTiming().progress ?? 0
    windowMask.setAttribute('y', String(1 - progress))
    windowMask.setAttribute('height', String(progress))
    pending = screen.requestAnimationFrame(tick)
  }
  tick()
  const clear = () => {
    screen.cancelAnimationFrame(pending)
    holder.remove()
  }
  void animation.finished.then(clear, clear)
  return animation
}
