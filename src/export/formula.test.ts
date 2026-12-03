import { describe, expect, it } from 'vitest'
import { formulaSvg } from './formula'

describe('formulaSvg', () => {
  it('EXP-002: a formula becomes a standalone SVG of paths, in the given colour', async () => {
    const { svg, ratio } = await formulaSvg('\\int_0^1 x^2 \\, dx = \\frac{1}{3}', {
      display: true,
      color: 'rgb(20, 30, 40)',
    })
    expect(svg).toMatch(/^<svg [^>]*xmlns="http:\/\/www\.w3\.org\/2000\/svg"/)
    expect(svg).toContain('<path')
    // Paths are inline, so the picture does not depend on fonts or on other parts of the file.
    expect(svg).not.toContain('<use')
    expect(svg).not.toContain('currentColor')
    expect(svg).toContain('rgb(20, 30, 40)')
    expect(ratio).toBeGreaterThan(1)
  })

  it('EXP-002 RND-004: invalid TeX is diagnosed before producing a standalone picture', async () => {
    await expect(
      formulaSvg('\\frac{1}{', { display: false, color: 'black' }),
    ).rejects.toMatchObject({
      name: 'MathOutputError',
      issues: [{ tex: '\\frac{1}{', detail: expect.any(String) }],
    })
  })

  it('EXP-002: color changes do not rewrite original TeX metadata or cached pictures', async () => {
    const tex = '\\text{currentColor}'
    const red = await formulaSvg(tex, { display: true, color: 'red' })
    const blue = await formulaSvg(tex, { display: true, color: 'blue' })
    expect(red.svg).toContain(`aria-label="${tex}"`)
    expect(blue.svg).toContain(`aria-label="${tex}"`)
    expect(red.svg).toContain('fill="red"')
    expect(blue.svg).toContain('fill="blue"')
    expect(red.svg).not.toContain('fill="blue"')
  })

  it.each(['oklch(60% 0.2 40)', 'color(srgb 0.1 0.2 0.3)'])(
    'EXP-002: preserves a concrete modern theme color: %s',
    async (color) => {
      expect((await formulaSvg('x', { display: true, color })).svg).toContain(`fill="${color}"`)
    },
  )

  it.each([
    'var(--color)',
    'url(https://example.test/paint)',
    'red;fill:url(x)',
    'inherit',
    'currentColor',
    'rgb(from currentColor r g b)',
  ])('EXP-002: refuses unresolved or active color dependencies: %s', async (color) => {
    await expect(formulaSvg('x', { display: false, color })).rejects.toThrow('color')
  })
})
