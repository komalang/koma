import { carriedShadows, markerBandColor, opaque, shadowOf } from '../look'
import { PptxLimitError } from './pptx-limit'

/** Effects that the editable PowerPoint writer cannot reproduce from computed CSS. */
const EFFECTS = ['background-image', 'box-shadow', 'text-shadow'] as const

/**
 * Whether an element draws nothing but its pictures (AST-010): no text, no fill, no frame and no
 * shadow, so its opacity is the pictures' transparency.
 */
function pictureOnly(element: Element, style: CSSStyleDeclaration): boolean {
  if (!element.querySelector('img, .pdf-figure > svg')) return false
  if ((element.textContent ?? '').trim() !== '') return false
  if (element.querySelector('.koma')) return false
  const clear = /^(?:transparent|rgba\([^)]*,\s*0(?:\.0*)?\s*\))$/u
  if (!clear.test(style.backgroundColor.trim())) return false
  if (style.boxShadow && style.boxShadow !== 'none') return false
  return (['Top', 'Right', 'Bottom', 'Left'] as const).every(
    (side) =>
      style[`border${side}Style`] === 'none' ||
      Number.parseFloat(style[`border${side}Width`]) === 0,
  )
}

/**
 * Whether an element is a line or a curve with no words (INS-010, LANG-031): it draws only its
 * stroke, so its opacity is the stroke's alpha, which PowerPoint draws.
 */
function strokeOnly(element: Element): boolean {
  return (
    element.matches('.line, .curve') &&
    !!element.querySelector(':scope > svg.line-stroke') &&
    (element.textContent ?? '').trim() === ''
  )
}

/** PowerPoint draws an element's line solid: any other side that is drawn is refused (LANG-004). */
function refuseUnsolidLines(style: CSSStyleDeclaration, page: number) {
  for (const side of ['Top', 'Right', 'Bottom', 'Left'] as const) {
    const line = style[`border${side}Style`]
    if (line !== 'none' && line !== 'solid' && Number.parseFloat(style[`border${side}Width`]) > 0)
      throw new PptxLimitError(page, `${line} borders`)
  }
}

/**
 * Refuse visible lost decoration before either GUI or CLI writes a PowerPoint file. A filled
 * box's single drop shadow, as a card has (THM-008), is one PowerPoint can draw: those boxes are
 * returned, for `assertShadowsCarried` once their looks are read.
 */
export function assertPptxDecorations(section: HTMLElement, page: number): Element[] {
  const shadowed: Element[] = []
  // PowerPoint frames are built from a single computed snapshot; CSS animations cannot be
  // carried into that editable output. Ask for a format that keeps them instead of silently
  // exporting an arbitrary frame. CSS transitions and zero-duration animations are static here.
  for (const animation of section.getAnimations({ subtree: true })) {
    if (!('animationName' in animation) || animation.playState === 'idle') continue
    const duration = animation.effect?.getTiming().duration
    if (typeof duration !== 'number' || duration <= 0) continue
    throw new PptxLimitError(page, 'CSS animation', 'HTML')
  }
  const shown = (element: Element) => {
    const style = getComputedStyle(element)
    if (style.visibility === 'hidden' || style.visibility === 'collapse') return false
    for (let at: Element | null = element; at; at = at.parentElement) {
      const drawn = getComputedStyle(at)
      if (drawn.display === 'none' || Number.parseFloat(drawn.opacity) === 0) return false
      if (at === section) break
    }
    return [...element.getClientRects()].some((rect) => rect.width > 0 && rect.height > 0)
  }
  const check = (element: Element, style: CSSStyleDeclaration, pseudo = '') => {
    if (
      style.display === 'none' ||
      style.visibility === 'hidden' ||
      style.visibility === 'collapse' ||
      Number.parseFloat(style.opacity) === 0
    )
      return
    for (const property of EFFECTS) {
      const value = style.getPropertyValue(property).trim()
      if (
        property === 'box-shadow' &&
        !pseudo &&
        shadowOf(value) &&
        opaque(style.backgroundColor)
      ) {
        shadowed.push(element)
        continue
      }
      if (
        !pseudo &&
        property === 'background-image' &&
        markerBandColor(element, value) !== undefined
      )
        continue
      if (value && value !== 'none') {
        const name = element.getAttribute('data-slot') ?? element.tagName.toLowerCase()
        throw new PptxLimitError(page, `${property} on ${name}${pseudo}`)
      }
    }
  }
  for (const element of [section, ...section.querySelectorAll('*')]) {
    if (element.classList.contains('koma')) {
      const style = getComputedStyle(element)
      const opacity = Number.parseFloat(style.opacity)
      // An element that holds only a picture fades the picture, and a line or a curve its
      // stroke, which PowerPoint can draw.
      if (
        Number.isFinite(opacity) &&
        opacity < 1 &&
        !pictureOnly(element, style) &&
        !strokeOnly(element)
      )
        throw new PptxLimitError(page, 'element opacity')
      refuseUnsolidLines(style, page)
      const fill = /^rgba\([^)]*,\s*([\d.]+)\s*\)$/.exec(style.backgroundColor)
      if (fill && Number(fill[1]) > 0 && Number(fill[1]) < 1)
        throw new PptxLimitError(page, 'translucent fill')
    }
    // A figure's line round its picture (LANG-004) is drawn as an element's is: solid only.
    if (element.classList.contains('koma-crop')) refuseUnsolidLines(getComputedStyle(element), page)
    if (!shown(element)) continue
    const computed = getComputedStyle(element)
    check(element, computed)
    for (const pseudo of ['::before', '::after']) {
      const style = getComputedStyle(element, pseudo)
      if (style.content !== 'none' && style.content !== 'normal' && style.content !== '')
        check(element, style, pseudo)
    }
  }
  return shadowed
}

/** Refuse a shadow the check let through when no exported shape took it. */
export function assertShadowsCarried(shadowed: Element[], page: number): void {
  for (const element of shadowed)
    if (!carriedShadows.has(element)) {
      const name = element.getAttribute('data-slot') ?? element.tagName.toLowerCase()
      throw new PptxLimitError(page, `box-shadow on ${name}`)
    }
}
