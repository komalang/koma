// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import { ownSvgIds } from './svg-ids'

describe('ownSvgIds (EXP-001)', () => {
  it('gives each drawing its own IDs and points its references at them', () => {
    const drawing =
      '<svg><defs><marker id="end"></marker></defs><path marker-end="url(#end)"></path><use href="#end"></use></svg>'
    const root = document.createElement('div')
    root.innerHTML = drawing + drawing
    ownSvgIds(root, 'p')
    const [first, second] = root.querySelectorAll('svg')
    expect(first?.querySelector('marker')?.id).toBe('end-p1')
    expect(second?.querySelector('marker')?.id).toBe('end-p2')
    expect(second?.querySelector('path')?.getAttribute('marker-end')).toBe('url(#end-p2)')
    expect(second?.querySelector('use')?.getAttribute('href')).toBe('#end-p2')
  })

  it('leaves a reference to something outside the drawing as it is', () => {
    const root = document.createElement('div')
    root.innerHTML = '<svg><g id="a"></g><path fill="url(#elsewhere)"></path></svg>'
    ownSvgIds(root, 'p')
    expect(root.querySelector('path')?.getAttribute('fill')).toBe('url(#elsewhere)')
  })
})
