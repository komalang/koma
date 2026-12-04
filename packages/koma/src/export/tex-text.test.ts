import { describe, expect, it } from 'vitest'
import { texText, texTextLoses } from './tex-text'

describe('inline math as text (EXP-005)', () => {
  it('writes letters, symbols and operators as the characters they stand for', () => {
    expect(texText('E = mc^2')).toBe('E = mc²')
    expect(texText('\\hbar\\omega / 2')).toBe('ℏω / 2')
    expect(texText('a \\approx 2.8 \\times 10^{3}')).toBe('a ≈ 2.8 × 10³')
    expect(texText('\\alpha \\leq \\beta')).toBe('α ≤ β')
  })

  it('raises and lowers what Unicode can, and brackets the rest', () => {
    expect(texText('x_1 + x_{n}')).toBe('x₁ + xₙ')
    expect(texText('e^{i\\pi} + 1 = 0')).toBe('e^(iπ) + 1 = 0')
  })

  it('writes fractions, roots, accents and words inside math', () => {
    expect(texText('\\frac{1}{2}')).toBe('1/2')
    expect(texText('\\tfrac{a+b}{c}')).toBe('(a+b)/c')
    expect(texText('\\sqrt{x}')).toBe('√x')
    expect(texText('\\bar n_\\text{cool}')).toBe('n̄_(cool)')
    expect(texText('\\hat a^\\dagger')).toBe('â†')
    expect(texText('\\left( x \\right)')).toBe('( x )')
    expect(texText('\\lvert\\Delta\\rvert < \\lVert\\psi\\rVert')).toBe('|Δ| < ‖ψ‖')
  })

  it('joins a letter written as a command to the letters after it, as a unit reads (EXP-005)', () => {
    // The space after a command only ends its name, as in TeX: microseconds read as one word.
    expect(texText('20\\,\\mu s')).toBe('20 μs')
    expect(texText('\\alpha x')).toBe('αx')
    // Between symbols and before numbers, the written space stays.
    expect(texText('\\alpha \\leq \\beta')).toBe('α ≤ β')
    expect(texText('2.8 \\times 10')).toBe('2.8 × 10')
  })

  it('keeps what it does not know readable', () => {
    expect(texText('\\mathcal{L}')).toBe('L')
    expect(texText('\\mathrm{d}x')).toBe('dx')
    expect(texText('\\foo')).toBe('foo')
  })
})

describe('RND-003, EXP-005: the physics package as text', () => {
  it('RND-003, EXP-005: writes kets, bras, products, absolute values and norms', () => {
    expect(texText('\\ket{\\psi}')).toBe('|ψ⟩')
    expect(texText('\\bra{\\phi}')).toBe('⟨ϕ|')
    expect(texText('\\braket{a}{b}')).toBe('⟨a|b⟩')
    expect(texText('\\braket{a|b}')).toBe('⟨a|b⟩')
    expect(texText('\\ket*{0}')).toBe('|0⟩')
    expect(texText('\\abs{x} + \\norm{v}')).toBe('|x| + ‖v‖')
  })

  it('RND-003, EXP-005: writes derivatives as a fraction, which the text form loses', () => {
    expect(texText('\\dv{f}{x}')).toBe('df/dx')
    expect(texText('\\pdv{f}{t}')).toBe('∂f/∂t')
    expect(texText('\\dv{x}')).toBe('d/dx')
    expect(texTextLoses('\\dv{f}{x}')).toBe(true)
    expect(texTextLoses('\\ket{0}')).toBe(false)
  })
})

describe('RND-003, EXP-005: physics text forms match the drawing', () => {
  it('RND-003, EXP-005: a braket with a bar keeps one argument, and a spaced brace is not a second', () => {
    expect(texText('\\braket{a|b} {x}')).toBe('⟨a|b⟩ x')
    expect(texText('\\braket{x|\\psi}{\\rm d}x')).toBe('⟨x|ψ⟩dx')
    expect(texText('\\braket{\\psi} {\\phi}')).toBe('⟨ψ⟩ ϕ')
    expect(texText('\\braket{\\psi}{\\phi}')).toBe('⟨ψ|ϕ⟩')
    expect(texText('\\braket{\\psi}{}^2')).toBe('⟨ψ⟩²')
    expect(texText('\\braket*{a} {b}')).toBe('⟨a|a⟩ b')
  })

  it('RND-003, EXP-005: a bra then a ket joins, as the drawing does', () => {
    expect(texText('\\bra{a}\\ket{b}')).toBe('⟨a|b⟩')
    expect(texText('\\bra{a} \\ket{b}')).toBe('⟨a|b⟩')
  })

  it('RND-003, EXP-005: the common physics commands have text forms', () => {
    expect(texText('\\expval{H}')).toBe('⟨H⟩')
    expect(texText('\\expval{H}{\\psi}')).toBe('⟨ψ|H|ψ⟩')
    expect(texText('\\mel{n}{H}{m}')).toBe('⟨n|H|m⟩')
    expect(texText('\\ketbra{a}{b}')).toBe('|a⟩⟨b|')
    expect(texText('\\comm{A}{B}')).toBe('[A, B]')
    expect(texText('\\acomm{A}{B}')).toBe('{A, B}')
    expect(texText('\\Tr\\rho')).toBe('Trρ')
    expect(texText('\\vb{E}')).toBe('E')
    expect(texText('\\grad f')).toBe('∇f')
    expect(texText('\\dd x')).toBe('dx')
    expect(texText('\\pqty{a+b}')).toBe('(a+b)')
    for (const tex of ['\\expval{H}', '\\comm{A}{B}', '\\ketbra{a}{b}', '\\bra{a}\\ket{b}'])
      expect(texTextLoses(tex), tex).toBe(false)
  })

  it('RND-003, EXP-005: a physics command with no text form says the text loses it', () => {
    expect(texTextLoses('\\mqty{a & b}')).toBe(true)
    expect(texTextLoses('\\order{x^2}')).toBe(true)
    expect(texTextLoses('\\qq{if}')).toBe(true)
    // TeX's own names are not physics': they keep their text.
    expect(texTextLoses('\\sin x + \\det A')).toBe(false)
  })
})

describe('RND-003, EXP-005: physics reads past a space where the drawing does', () => {
  it('RND-003, EXP-005: only \\braket keeps its second argument next to the first', () => {
    expect(texText('\\ketbra{a} {b}')).toBe('|a⟩⟨b|')
    expect(texText('\\expval{A} {\\psi}')).toBe('⟨ψ|A|ψ⟩')
    expect(texText('\\dv{f} {x}')).toBe('df/dx')
    expect(texText('\\braket{a} {b}')).toBe('⟨a⟩ b')
  })
})
