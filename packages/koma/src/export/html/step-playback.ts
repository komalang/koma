/**
 * Step plan, box/code reveal, and Web Animations API entrance playback helpers inlined into
 * the standalone HTML player (EXP-004, FMT-016, CODE-004, LANG-045).
 */
import {
  drawnSteps,
  revealBoxes,
  revealCode,
  revealed,
  stepCount,
} from '../../render/motion/step-reveal'

export const STEP_PLAYBACK_JS = `
  const drawnSteps = (${drawnSteps.toString()})
  const stepCount = (${stepCount.toString()})
  const buildPlan = (slide) => {
    if (!interactiveSteps || !slide) return { boxes: [], code: [], total: 0 }
    const { boxes, code } = drawnSteps(slide)
    return { boxes, code, total: stepCount({ boxes, code }) }
  }
  const plans = slides.map(buildPlan)
  const planOf = (index) => plans[index] || { boxes: [], code: [], total: 0 }
  const revealed = (${revealed.toString()})
  const revealBoxes = (${revealBoxes.toString()})
  const revealCode = (${revealCode.toString()})
  const revealSlide = (slide, plan, s) => {
    if (!interactiveSteps || !slide) return
    const state = revealed(plan, s)
    revealBoxes(slide, state.upTo)
    revealCode(slide, state.code)
  }
  let riseIds = 0
  const cssMayClip = (style) => {
    if (style.clipPath && style.clipPath !== 'none') return true
    if ((style.animationName || '').split(',').some((n) => n.trim() && n.trim() !== 'none')) return true
    return (
      (style.transitionProperty || '').split(',').some((p) => p.trim() === 'all' || p.trim() === 'clip-path') &&
      (style.transitionDuration || '').split(',').some((t) => readDuration(t, 0) > 0)
    )
  }
  const riseWithExistingClip = (el, duration) => {
    const svg = 'http://www.w3.org/2000/svg'
    const holder = document.createElementNS(svg, 'svg')
    holder.setAttribute('aria-hidden', 'true')
    holder.style.cssText = 'position:absolute;width:0;height:0;pointer-events:none'
    const filter = document.createElementNS(svg, 'filter')
    do filter.id = 'koma-rise-clip-' + (++riseIds)
    while (document.getElementById(filter.id))
    filter.setAttribute('x', '0')
    filter.setAttribute('y', '0')
    filter.setAttribute('width', '1')
    filter.setAttribute('height', '1')
    filter.setAttribute('primitiveUnits', 'objectBoundingBox')
    const mask = document.createElementNS(svg, 'feFlood')
    mask.setAttribute('x', '0')
    mask.setAttribute('y', '1')
    mask.setAttribute('width', '1')
    mask.setAttribute('height', '0')
    mask.setAttribute('flood-color', 'white')
    mask.setAttribute('result', 'koma-window')
    const cut = document.createElementNS(svg, 'feComposite')
    cut.setAttribute('in', 'SourceGraphic')
    cut.setAttribute('in2', 'koma-window')
    cut.setAttribute('operator', 'in')
    filter.append(mask, cut)
    holder.append(filter)
    const root = el.getRootNode()
    ;(root instanceof ShadowRoot ? root : document.body).append(holder)
    const ref = 'u' + 'rl("#' + filter.id + '")'
    const animation = el.animate([{ filter: ref }, { filter: ref }], {
      duration,
      easing: 'ease-out',
      composite: 'add',
    })
    let pending = 0
    const tick = () => {
      const progress = animation.effect?.getComputedTiming().progress ?? 0
      mask.setAttribute('y', String(1 - progress))
      mask.setAttribute('height', String(progress))
      pending = requestAnimationFrame(tick)
    }
    tick()
    const clear = () => { cancelAnimationFrame(pending); holder.remove() }
    void animation.finished.then(clear, clear)
    return animation
  }
  const animateEntrances = (page, previous, current) => {
    if (!page || current <= previous || motion.matches) return []
    const out = []
    for (const el of page.querySelectorAll('[data-step-effect]')) {
      const group = Number(el.dataset.step)
      if (group <= previous || group > current || typeof el.animate !== 'function') continue
      const effect = el.dataset.stepEffect
      const frames =
        effect === 'fade'
          ? [{ filter: 'opacity(0)' }, { filter: 'opacity(1)' }]
          : effect === 'rise'
            ? [{ clipPath: 'inset(100% 0 0 0)' }, { clipPath: 'inset(0)' }]
            : undefined
      if (!frames) continue
      const style = getComputedStyle(el)
      const duration = readDuration(style.getPropertyValue('--koma-step-duration'), 250)
      if (duration <= 0) continue
      const animation =
        effect === 'rise' && cssMayClip(style)
          ? riseWithExistingClip(el, duration)
          : el.animate(frames, {
              duration,
              easing: effect === 'fade' ? 'linear' : 'ease-out',
              ...(effect === 'fade' ? { composite: 'add' } : {}),
            })
      if (animation) out.push(animation)
    }
    return out
  }
`
