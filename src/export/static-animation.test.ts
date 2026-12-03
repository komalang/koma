// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest'
import { freezeAnimations, stillPseudoElements } from './static-animation'

afterEach(() => {
  document.body.innerHTML = ''
})

describe('SRC-004: export-only pages keep still without restyling the app for each page', () => {
  it('keeps the pseudo-elements of the frame’s pages still, and only those', () => {
    const frame = document.createElement('div')
    const style = stillPseudoElements(frame)
    frame.append(style)
    document.body.append(frame)
    expect(frame.hasAttribute('data-koma-still')).toBe(true)
    const selectors = (style.textContent ?? '').replace(/\{.*$/, '').split(',')
    expect(selectors).toHaveLength(4)
    for (const selector of selectors) expect(selector).toMatch(/^\[data-koma-still\] \.slide/)
    expect(style.textContent).toContain('{animation:none!important}')
  })

  it('freezes a page drawn inside such a frame without a style sheet of its own', () => {
    const host = document.createElement('div')
    host.innerHTML = '<section class="slide"><p>Words</p></section>'
    document.body.append(host)
    // jsdom runs no animations; the browser's list is empty here too.
    Object.assign(host, { getAnimations: () => [] })
    freezeAnimations(host, { pseudoElements: false })
    expect(host.querySelector('style')).toBeNull()
    expect(host.querySelector('p')?.style.getPropertyValue('animation')).toBe('none')
    expect(host.querySelector('p')?.style.getPropertyPriority('animation')).toBe('important')
  })

  it('still puts its own sheet in when asked to freeze a page on its own', () => {
    const host = document.createElement('div')
    host.innerHTML = '<section class="slide"></section>'
    freezeAnimations(host)
    expect(host.firstElementChild?.tagName).toBe('STYLE')
  })
})
