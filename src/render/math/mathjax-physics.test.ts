import { SerializedMmlVisitor } from '@mathjax/src/js/core/MmlTree/SerializedMmlVisitor.js'
import { TeX } from '@mathjax/src/js/input/tex.js'
import { mathjax } from '@mathjax/src/js/mathjax.js'
import { describe, expect, it } from 'vitest'
import { LocalNewcmFont } from './mathjax-newcm-font'
import { createMathJaxSvgEngine, packages } from './mathjax-svg'

/** The characters a formula reads as, in order, from its MathML: what it means, not how it looks. */
function reads(tex: string): string {
  const document = mathjax.document('', {
    InputJax: new TeX({ packages: packages.filter((name) => name !== 'bussproofs') }),
  })
  const node = document.convert(tex, { display: true, end: 'compile' })
  const mml = new SerializedMmlVisitor().visitTree(node)
  const text = [...mml.matchAll(/>([^<]+)</g)].map((found) => found[1]?.trim() ?? '').join('')
  return text.replace(/&#x([0-9A-F]+);/gi, (_, hex) =>
    String.fromCodePoint(Number.parseInt(hex, 16)),
  )
}

describe('RND-003: the physics package in every formula', () => {
  const engine = createMathJaxSvgEngine(new LocalNewcmFont(), 'newcm')

  it('RND-003: physics commands draw, with no error', async () => {
    for (const tex of [
      '\\dv{f}{x}',
      '\\pdv{f}{x}{y}',
      '\\ket{\\psi}',
      '\\bra{\\phi}',
      '\\braket{\\phi}{\\psi}',
      '\\abs{x}',
      '\\norm{v}',
      '\\qty(\\frac{a}{b})',
      '\\expval{H}',
      '\\mel{n}{H}{m}',
      '\\comm{A}{B}',
      '\\Tr\\rho',
      '\\divergence\\vb{E}',
      '\\ce{H2O}',
    ]) {
      const result = await engine.render({ tex, display: true })
      expect(result.error, tex).toBeUndefined()
      expect(result.markup, tex).toContain('<path')
    }
  })

  it('RND-003: physics reads as physics', () => {
    expect(reads('\\dv{f}{x}')).toBe('dfdx')
    expect(reads('\\pdv{f}{x}')).toBe('∂f∂x')
    expect(reads('\\ket{\\psi}')).toBe('|ψ⟩')
    expect(reads('\\bra{\\phi}')).toBe('⟨ϕ|')
    expect(reads('\\abs{x}')).toBe('|x|')
    expect(reads('\\norm{v}')).toBe('‖v‖')
  })

  it('RND-003: \\braket reads both the physics and the braket package way', () => {
    // physics: two arguments, or a star.
    expect(reads('\\braket{a}{b}')).toBe('⟨a|b⟩')
    expect(reads('\\braket*{a}{b}')).toBe('⟨a|b⟩')
    // braket: one argument with its bar, as formulas wrote it before physics was there.
    expect(reads('\\braket{a|b}')).toBe('⟨a|b⟩')
    expect(reads('\\braket{a}')).toBe('⟨a⟩')
  })

  it('RND-003: a braket with a bar keeps one argument, and a spaced or empty brace is not a second', () => {
    expect(reads('\\braket{a|b} {x}')).toBe('⟨a|b⟩x')
    expect(reads('\\braket{x|\\psi}{\\rm d}x')).toBe('⟨x|ψ⟩dx')
    expect(reads('\\braket{\\psi}{}^2')).toBe('⟨ψ⟩2')
    expect(reads('\\braket{\\psi} {\\phi}')).toBe('⟨ψ⟩ϕ')
    expect(reads('\\braket*{a} {b}')).toBe('⟨a|a⟩b')
  })

  it('RND-003: physics sizes a bra and a ket with their contents, and a bra then a ket joins', () => {
    expect(reads('\\bra{a}\\ket{b}')).toBe('⟨a|b⟩')
    expect(reads('\\ket{\\frac{a}{b}}')).toBe('|ab⟩')
  })

  it('RND-003: names TeX itself defines keep their meaning', () => {
    expect(reads('a \\div b')).toBe('a÷b')
    expect(reads('\\Re z + \\Im z')).toBe('ℜz+ℑz')
    expect(reads('\\sin(x)')).toBe('sin⁡(x)')
    expect(reads('\\exp x')).toContain('exp')
    expect(reads('\\divergence E')).toContain('∇')
  })

  it("RND-003: a formula's own macros win over physics", () => {
    expect(reads('\\newcommand{\\ket}[1]{[#1]}\\ket{x}')).toBe('[x]')
    expect(reads('\\renewcommand{\\abs}[1]{#1!}\\abs{n}')).toBe('n!')
    expect(reads('\\def\\dv{D}\\dv')).toBe('D')
  })
})
