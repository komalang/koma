import type { Finding } from '../core/lang/core'
import type { Document } from '../core/model/deck'
import type { AnimationPlan } from '../render/motion/animation-isolation'
import { applyAnimationSheet } from '../render/motion/animation-isolation'
import { renderSlide } from '../render/slide'
import { stepCssMotionIn } from '../render/step-css-motion'

/** Measure the winning motion declarations, including media and the page's style scopes. */
export function scanDeckCssMotion(
  deck: Document,
  options: {
    source?: string | undefined
    base?: string | undefined
    animationContext?: AnimationPlan | undefined
    surveyOthers?: boolean | undefined
  },
) {
  const findings: Finding[] = []
  if (
    (deck.page.kind !== undefined && deck.page.kind !== 'slide') ||
    !deck.slides.some((slide) => /\bstep\s*=/u.test(slide.content.text))
  )
    return { findings, otherAnimation: false, stepped: false }
  const host = document.createElement('div')
  host.inert = true
  host.setAttribute('aria-hidden', 'true')
  host.style.cssText = 'position:fixed;left:-100000px;top:0;'
  host.style.setProperty('--page-width', `${deck.page.width}px`)
  host.style.setProperty('--page-height', `${deck.page.height}px`)
  document.body.append(host)
  let otherAnimation = false
  let stepped = false
  try {
    for (const slide of deck.slides) {
      const sheet = options.animationContext?.sheets.get(slide.content)
      host.innerHTML = renderSlide(slide, { base: options.base, animationContext: sheet })
      const section = host.querySelector<HTMLElement>('.slide')
      if (!section) continue
      if (sheet) applyAnimationSheet(section, sheet)
      const page = stepCssMotionIn(section, options.source ?? '', slide.from, options.surveyOthers)
      findings.push(...page.findings)
      otherAnimation ||= page.otherAnimation
      stepped ||= page.stepped
    }
  } finally {
    host.remove()
  }
  return { findings, otherAnimation, stepped }
}
