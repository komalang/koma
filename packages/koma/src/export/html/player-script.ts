import { createPageTurn, motionDuration, pageMotionAt } from '../../render/motion/page-motion'
import { STEP_PLAYBACK_JS } from './step-playback'

/**
 * Standalone HTML player script (EXP-004, SHR-001): keyboard, click, swipe, and URL-hash
 * navigation with step-by-step build playback, entrance animations, laser pointer (PRS-007),
 * and floating viewer controls.
 */
export const PLAYER_JS = `
(() => {
  // Animated pictures show their first frame while the reader asks for less motion (LANG-034).
  const motion = matchMedia('(prefers-reduced-motion: reduce)')
  const animated = [...document.querySelectorAll('img[data-koma-still]')].map((img) => [img, img.getAttribute('src')])
  const holdPictures = () => {
    for (const [img, src] of animated) img.setAttribute('src', motion.matches ? img.getAttribute('data-koma-still') : src)
  }
  holdPictures()
  motion.addEventListener('change', holdPictures)
  const slides = [...document.querySelectorAll('.player > .slide')]
  const interactiveSteps = INTERACTIVE_STEPS
  const viewerControls = VIEWER_CONTROLS
  const readDuration = (${motionDuration.toString()})
  const hydrated = new WeakSet()
  const hydrate = (slide) => {
    if (!slide || hydrated.has(slide)) return
    hydrated.add(slide)
    const definition = slide.querySelector(':scope > template[data-koma-shadow-sheet]')
    if (!definition) return
    const css = definition.content.querySelector('style')?.textContent || ''
    let sheet
    try { sheet = new CSSStyleSheet(); sheet.replaceSync(css) } catch { sheet = undefined }
    for (const host of [slide, ...slide.querySelectorAll('[data-koma-shadow-host]')]) {
      let root = host.shadowRoot
      if (!root) {
        const template = host.querySelector(':scope > template[shadowrootmode="open"]')
        if (!template) continue
        root = host.attachShadow({ mode: 'open' })
        root.append(template.content)
        template.remove()
      }
      try {
        if (!sheet || !('adoptedStyleSheets' in root)) throw Error('No shared stylesheets')
        root.adoptedStyleSheets = [...root.adoptedStyleSheets, sheet]
      } catch {
        const style = document.createElement('style')
        style.textContent = css
        root.prepend(style)
      }
    }
    definition.remove()
  }
${STEP_PLAYBACK_JS}
  const keys = { ArrowRight: 1, ' ': 1, PageDown: 1, ArrowDown: 1, ArrowLeft: -1, PageUp: -1, ArrowUp: -1 }
  let embedded = false
  try { embedded = window.self !== window.top } catch { embedded = true }
  if (embedded) document.documentElement.dataset.komaEmbedded = 'true'
  if (viewerControls) document.documentElement.dataset.komaViewerControls = 'true'
  let at = 0
  let step = 0
  let initialized = false
  let entrances = []
  let bar = null
  let embedCount = null
  let prevBtn = null
  let nextBtn = null
  const finishEntrances = () => {
    for (const animation of entrances) animation.cancel()
    entrances = []
  }
  const updateControls = () => {
    const total = planOf(at).total
    if (embedCount) {
      const base = (at + 1) + ' / ' + slides.length
      embedCount.textContent = total > 0 ? base + ' \u00b7 ' + step + '/' + total : base
    }
    if (prevBtn) prevBtn.setAttribute('aria-disabled', String(at === 0 && step === 0))
    if (nextBtn) nextBtn.setAttribute('aria-disabled', String(at >= slides.length - 1 && step >= total))
  }
  const hashFor = (index, s) => (s > 0 ? '#' + (index + 1) + '.' + s : '#' + (index + 1))
  const parseHash = (raw) => {
    const text = (raw || '').replace(/^#/, '')
    const match = /^(\\d+)(?:\\.(\\d+))?$/.exec(text)
    if (match) return { index: Math.max(0, Number(match[1]) - 1), step: Number(match[2] || 0) }
    return { index: Math.max(0, (parseInt(text, 10) || 1) - 1), step: 0 }
  }
  const replaceHash = () => {
    try { history.replaceState(null, '', hashFor(at, step)) } catch { /* sandboxed iframe disallows replaceState */ }
  }
  const navigation = (${createPageTurn.toString()})(document, () => slides[at], readDuration)
  const effectAt = (${pageMotionAt.toString()})
  const show = (n, s = 0, instant = false) => {
    if (slides.length === 0) return
    navigation.finish()
    finishEntrances()
    const to = Math.max(0, Math.min(slides.length - 1, n))
    const toStep = Math.max(0, Math.min(planOf(to).total, s))
    if (initialized && to === at && toStep === step) return
    const commit = (animate) => {
      const prevStep = to === at ? step : 0
      at = to
      step = toStep
      initialized = true
      hydrate(slides[at])
      slides.forEach((slide, i) => { slide.hidden = i !== at })
      const plan = planOf(at)
      revealSlide(slides[at], plan, step)
      if (animate && toStep > prevStep) {
        entrances = animateEntrances(slides[at], revealed(plan, prevStep).upTo, revealed(plan, step).upTo)
      }
      updateControls()
      replaceHash()
    }
    if (!initialized || to === at) {
      commit(!instant && initialized)
      return
    }
    const effect = instant ? undefined : effectAt(at, to, (index) => slides[index]?.dataset.komaTransition)
    navigation.turn(effect, to > at ? 'forward' : 'backward', () => commit(false))
  }
  const move = (dir) => {
    navigation.finish()
    if (dir > 0) {
      if (step < planOf(at).total) show(at, step + 1, false)
      else if (at < slides.length - 1) show(at + 1, 0, false)
    } else if (dir < 0) {
      if (step > 0) show(at, step - 1, true)
      else if (at > 0) show(at - 1, planOf(at - 1).total, false)
    }
  }
  const canFullscreen = () =>
    Boolean(document.fullscreenEnabled && typeof document.documentElement.requestFullscreen === 'function')
  const toggleFullscreen = () => {
    if (!canFullscreen()) return false
    try {
      if (document.fullscreenElement) {
        Promise.resolve(document.exitFullscreen()).catch(() => undefined)
      } else {
        Promise.resolve(document.documentElement.requestFullscreen()).catch(() => undefined)
      }
      return true
    } catch {
      return false
    }
  }
  const fit = () => document.documentElement.style.setProperty(
    '--fit', String(Math.min(innerWidth / PAGE_WIDTH, innerHeight / PAGE_HEIGHT)))
  addEventListener('resize', fit)
  const player = document.querySelector('.player')
  const coarse = matchMedia('(pointer: coarse)')
  let idleTimer = 0
  const wakeControls = () => {
    if (!bar) return
    bar.classList.remove('is-idle')
    clearTimeout(idleTimer)
    if (coarse.matches) return
    idleTimer = setTimeout(() => {
      if (bar && !coarse.matches && !bar.matches(':hover') && !bar.contains(document.activeElement)) {
        bar.classList.add('is-idle')
      }
    }, 2500)
  }
  if ((embedded || viewerControls) && player) {
    bar = document.createElement('div')
    bar.className = 'embed-controls'
    bar.setAttribute('role', 'toolbar')
    bar.setAttribute('aria-label', 'Slide controls')
    const mkBtn = (label, text, onClick) => {
      const b = document.createElement('button')
      b.type = 'button'
      b.textContent = text
      b.setAttribute('aria-label', label)
      b.addEventListener('click', (e) => {
        e.stopPropagation()
        if (b.getAttribute('aria-disabled') === 'true') return
        wakeControls()
        onClick()
      })
      return b
    }
    prevBtn = mkBtn('Previous slide', '\u2039', () => move(-1))
    embedCount = document.createElement('span')
    embedCount.className = 'embed-count'
    embedCount.setAttribute('aria-live', 'polite')
    nextBtn = mkBtn('Next slide', '\u203a', () => move(1))
    bar.append(prevBtn, embedCount, nextBtn)
    if (canFullscreen()) {
      bar.append(mkBtn('Toggle fullscreen', '\u26f6', () => { toggleFullscreen() }))
    }
    bar.addEventListener('click', (e) => e.stopPropagation())
    bar.addEventListener('pointerenter', wakeControls)
    bar.addEventListener('pointerleave', wakeControls)
    bar.addEventListener('focusin', wakeControls)
    bar.addEventListener('focusout', wakeControls)
    document.body.append(bar)
    wakeControls()
  }
  const dot = document.createElement('div')
  dot.className = 'laser-dot'
  dot.setAttribute('aria-hidden', 'true')
  dot.hidden = true
  document.body.append(dot)
  let laser = false
  const point = (event) => {
    wakeControls()
    const box = laser && slides[at] ? slides[at].getBoundingClientRect() : undefined
    const inside = box && event.clientX >= box.left && event.clientX <= box.right &&
      event.clientY >= box.top && event.clientY <= box.bottom
    dot.hidden = !inside
    if (!inside) return
    dot.style.left = event.clientX + 'px'
    dot.style.top = event.clientY + 'px'
    dot.style.setProperty('--laser-size', Math.max(LASER_LEAST, box.height * LASER_SHARE) + 'px')
  }
  addEventListener('pointermove', point)
  document.documentElement.addEventListener('pointerleave', () => { dot.hidden = true })
  const isInteractive = (target) =>
    target instanceof Element && target.closest('a, button, [role="button"], .embed-controls') !== null
  addEventListener('keydown', (event) => {
    if (event.metaKey || event.ctrlKey || event.altKey) return
    wakeControls()
    if (event.key === 'l' || event.key === 'L') {
      event.preventDefault()
      laser = !laser
      player?.classList.toggle('laser-on', laser)
      if (!laser) dot.hidden = true
      return
    }
    if (event.key === 'f' || event.key === 'F') {
      event.preventDefault()
      toggleFullscreen()
      return
    }
    if (event.key === ' ' && isInteractive(event.target)) return
    if (event.key === 'Home') {
      event.preventDefault()
      show(0, 0, true)
      return
    }
    if (event.key === 'End') {
      event.preventDefault()
      const last = slides.length - 1
      show(last, planOf(last).total, true)
      return
    }
    if (!(event.key in keys)) return
    event.preventDefault()
    move(keys[event.key])
  })
  let touchStart = null
  let swipedAt = 0
  addEventListener('touchstart', (event) => {
    if (event.touches.length !== 1 || isInteractive(event.target)) { touchStart = null; return }
    const t = event.touches[0]
    touchStart = { x: t.clientX, y: t.clientY }
  }, { passive: true })
  addEventListener('touchend', (event) => {
    if (!touchStart || event.changedTouches.length === 0) return
    const t = event.changedTouches[0]
    const dx = t.clientX - touchStart.x
    const dy = t.clientY - touchStart.y
    touchStart = null
    if (Math.abs(dx) >= 40 && Math.abs(dx) > Math.abs(dy) * 1.2) {
      swipedAt = Date.now()
      move(dx < 0 ? 1 : -1)
    }
  }, { passive: true })
  addEventListener('click', (event) => {
    if (Date.now() - swipedAt < 400 || event.defaultPrevented) return
    if (isInteractive(event.target)) return
    if (getSelection()?.toString()) return
    move(event.clientX < innerWidth / 3 ? -1 : 1)
  })
  const fromAddress = () => {
    const target = parseHash(location.hash)
    show(target.index, target.step, true)
  }
  addEventListener('hashchange', fromAddress)
  fit()
  fromAddress()
})()
`
