import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { JSDOM } from 'jsdom'
import { describe, expect, it, vi } from 'vitest'
import type { MathEngine } from './math/math-engine'
import { LocalFiraFont } from './math/mathjax-fira-font'
import { LocalNewcmFont } from './math/mathjax-newcm-font'
import { LocalStix2Font } from './math/mathjax-stix2-font'
import { createMathJaxSvgEngine } from './math/mathjax-svg'

/**
 * The contract every math engine must keep, written against MathEngine alone so a
 * replacement engine can be checked by adding one line below (docs/adr/math-renderer.md).
 */
const engines: [string, () => MathEngine][] = [
  ['MathJax SVG with Fira', () => createMathJaxSvgEngine(new LocalFiraFont(), 'fira')],
  ['MathJax SVG with STIX2', () => createMathJaxSvgEngine(new LocalStix2Font(), 'stix2')],
  [
    'MathJax SVG with New Computer Modern',
    () => createMathJaxSvgEngine(new LocalNewcmFont(), 'newcm'),
  ],
]

/** Every formula in the bundled examples, plus forms the tests rely on. */
function corpus(): string[] {
  const found = new Set<string>([
    'x^2',
    '\\frac{a}{b}',
    '\\sqrt{2}',
    '\\sum_{i=1}^{n} i',
    '\\int_0^1 x^2\\,dx',
    '\\mathbf{v} \\cdot \\mathit{w}',
    '\\begin{pmatrix}1&0\\\\0&1\\end{pmatrix}',
    '\\ce{2H2 + O2 -> 2H2O}',
  ])
  const walk = (dir: string) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const path = join(dir, entry.name)
      if (entry.isDirectory()) walk(path)
      else if (entry.name.endsWith('.koma'))
        for (const match of readFileSync(path, 'utf8').matchAll(
          /\$\$([\s\S]+?)\$\$|\$([^$\n]+)\$/g,
        )) {
          const tex = (match[1] ?? match[2] ?? '').trim()
          if (tex) found.add(tex)
        }
    }
  }
  walk('examples')
  return [...found]
}

describe.each(engines)('RND-003 RND-004 EXP-002: math engine contract, %s', (_name, create) => {
  const engine = create()

  it('draws every example formula locally as one sized SVG', async () => {
    const fetch = vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('offline'))
    try {
      const formulas = corpus()
      expect(formulas.length).toBeGreaterThan(10)
      for (const tex of formulas)
        for (const display of [false, true]) {
          const result = await engine.render({ tex, display }).catch((error: unknown) => {
            throw new Error(`${tex}: ${error}`)
          })
          expect(result.error, tex).toBeUndefined()
          expect(result.format, tex).toBe('svg')
          expect(result.ratio, tex).toBeGreaterThan(0)
          const svg = new JSDOM(result.markup, { contentType: 'image/svg+xml' }).window.document
          expect(svg.documentElement.localName, tex).toBe('svg')
          expect(svg.querySelector('script,foreignObject,image'), tex).toBeNull()
        }
      expect(fetch).not.toHaveBeenCalled()
    } finally {
      fetch.mockRestore()
    }
  })

  it('reports invalid TeX and unavailable glyphs as failures, never as a picture', async () => {
    for (const tex of ['\\frac{1}{', '\\undefinedcommand', '\\left( x', '日本語']) {
      // An engine may answer with an error result or reject; both reach the view as an error.
      const failure = await engine.render({ tex, display: false }).then(
        (result) => result.error,
        (error: unknown) => String(error),
      )
      expect(failure, tex).toBeTruthy()
    }
  })

  it('never lets a macro defined in one formula reach the next', async () => {
    const first = await engine.render({
      tex: '\\def\\contractMacro{x}\\contractMacro',
      display: true,
    })
    expect(first.error).toBeUndefined()
    expect((await engine.render({ tex: '\\contractMacro', display: true })).error).toBeTruthy()
  })
})
