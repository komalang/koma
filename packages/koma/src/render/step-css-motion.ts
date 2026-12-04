import type { Finding } from '../core/lang/core'
import { motionDuration } from './motion/page-motion'

/** Scan only actual authored CSS, before any presentation entrance animations are started. */
export function stepCssMotionIn(
  root: HTMLElement,
  source: string,
  pageFrom: number,
  surveyOthers = false,
) {
  const findings: Finding[] = []
  const screen = root.ownerDocument.defaultView
  if (
    !screen ||
    (root.dataset.documentType ?? 'slide') !== 'slide' ||
    (!surveyOthers && !root.querySelector('[data-step]'))
  )
    return { findings, otherAnimation: false, stepped: false }

  const elements = [root, ...root.querySelectorAll<HTMLElement>(surveyOthers ? '*' : '[data-step]')]
  let otherAnimation = false
  let stepped = false
  const animationNamed = (name: string) =>
    name.split(',').some((value) => value.trim() && value.trim() !== 'none')
  for (const element of elements) {
    const style = screen.getComputedStyle(element)
    const animated = animationNamed(style.animationName)
    if (surveyOthers && !otherAnimation && element.matches('.slide, .koma, .page-counter'))
      otherAnimation = ['::before', '::after'].some((pseudo) =>
        animationNamed(screen.getComputedStyle(element, pseudo).animationName),
      )
    if (!element.hasAttribute('data-step') || !element.hasAttribute('data-from')) {
      if (animated) otherAnimation = true
      continue
    }
    const transitioning = style.transitionDuration
      .split(',')
      .some((time) => motionDuration(time, 0) > 0)
    if (!animated && !transitioning) continue
    stepped = true
    const from = pageFrom + Number(element.dataset.from)
    const to = pageFrom + Number(element.dataset.to)
    if (
      !Number.isInteger(from) ||
      !Number.isInteger(to) ||
      from < 0 ||
      to < from ||
      to > source.length
    )
      continue
    findings.push({
      level: 'note',
      code: 'step-css-motion-not-exported',
      line: source.slice(0, from).split('\n').length,
      range: { from, to },
    })
  }
  return { findings, otherAnimation, stepped }
}
