import { JSDOM } from 'jsdom'
import { expect, it, vi } from 'vitest'
import { drawMath, mathRendererFor } from './math/math-renderer'
import { LocalFiraFont } from './math/mathjax-fira-font'
import { LocalNewcmFont } from './math/mathjax-newcm-font'
import { LocalStix2Font } from './math/mathjax-stix2-font'

it('RND-003 THM-001: Fira is explicit default and theme instances separate paths, dimensions and cache', async () => {
  const source = { tex: '\\int_0^1 x^2\\,dx+\\mathcal{A}+\\mathbb{R}', display: true }
  const fira = mathRendererFor('fira'),
    stix = mathRendererFor('stix2'),
    newcm = mathRendererFor('newcm')
  expect(drawMath).toBe(fira)
  expect(fira.profile.font).toBe('fira+mhchem')
  expect(stix.profile.font).toBe('stix2+mhchem')
  expect(newcm.profile.font).toBe('newcm+mhchem')
  const a = await fira(source),
    b = await stix(source),
    c = await newcm(source)
  for (const result of [a, b, c]) expect(result.error).toBeUndefined()
  expect(new Set([a.markup, b.markup, c.markup]).size).toBe(3)
  expect(new Set([a.ratio, b.ratio, c.ratio]).size).toBe(3)
  expect(await fira(source)).toBe(a)
  expect(await stix(source)).toBe(b)
  expect(await newcm(source)).toBe(c)
  for (const result of [a, b, c]) {
    const xml = new JSDOM(result.markup, { contentType: 'image/svg+xml' }).window.document
    expect(xml.querySelector('path')).not.toBeNull()
    expect(xml.documentElement.getAttribute('width')).toMatch(/em$/)
    expect(xml.documentElement.getAttribute('height')).toMatch(/em$/)
    expect(result.markup).not.toMatch(/(?:[\d.])ex\b/)
    expect(xml.querySelector('use,image,script,foreignObject,[href],[id]')).toBeNull()
    expect(xml.documentElement.getAttribute('aria-label')).toBe(source.tex)
  }
  expect(source.tex).toContain('\\int')
})

it.each(['fira', 'stix2', 'newcm'] as const)(
  'RND-003 RND-004: %s ranges and chemistry are local; arbitrary loaders fail closed',
  async (name) => {
    const fetch = vi.spyOn(globalThis, 'fetch').mockRejectedValue(Error('offline'))
    try {
      const font =
        name === 'fira'
          ? new LocalFiraFont()
          : name === 'stix2'
            ? new LocalStix2Font()
            : new LocalNewcmFont()
      await expect(font.loadDynamicFiles()).resolves.toBeDefined()
      await expect(
        font.loadDynamicFile({
          extension: 'remote',
          file: 'https://example.test/font',
        } as Parameters<typeof font.loadDynamicFile>[0]),
      ).rejects.toThrow('font range')
      const result = await mathRendererFor(name)({ tex: '\\ce{2H2 + O2 -> 2H2O}', display: false })
      expect(result.error).toBeUndefined()
      expect(result.markup).toContain('<path')
      expect(fetch).not.toHaveBeenCalled()
      await expect(mathRendererFor(name)({ tex: '日本', display: false })).rejects.toThrow('glyph')
    } finally {
      fetch.mockRestore()
    }
  },
)

it.each([
  ['Devanagari, licensed apart', '\u0928\u092e', 'devanagari'],
  ['Cyrillic, a text script', '\u0416\u0418', 'cyrillic'],
  ['polytonic Greek, a text script', '\u1F00', 'greek'],
])(
  'RND-003: New Computer Modern leaves out %s; its letters are text it lacks',
  async (_, letters, range) => {
    const draw = mathRendererFor('newcm')
    const words = await draw({ tex: `\\text{${letters}} + x`, display: false })
    expect(words.error).toBeUndefined()
    expect(words.markup).toMatch(/<text[^>]*font-family="inherit"/)
    await expect(draw({ tex: letters, display: false })).rejects.toThrow('glyph')
    await expect(
      new LocalNewcmFont().loadDynamicFile({
        extension: '',
        file: range,
      } as Parameters<LocalNewcmFont['loadDynamicFile']>[0]),
    ).rejects.toThrow('font range')
  },
)

it('RND-003: New Computer Modern keeps the Greek, script and blackboard letters formulas use', async () => {
  const result = await mathRendererFor('newcm')({
    tex: '\\alpha\\Omega\\varphi+\\mathcal{A}+\\mathbb{R}+\\mathfrak{g}+\\boldsymbol{\\omega}',
    display: false,
  })
  expect(result.error).toBeUndefined()
  expect(result.markup).not.toContain('<text')
})
