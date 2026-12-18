import { JSDOM } from 'jsdom'
import { expect, it, vi } from 'vitest'
import { LocalFiraFont } from './mathjax-fira-font'
import { LocalNewcmFont } from './mathjax-newcm-font'
import { LocalStix2Font } from './mathjax-stix2-font'
import { createMathJaxSvgEngine } from './mathjax-svg'

const mathJaxSvgEngine = createMathJaxSvgEngine(new LocalFiraFont(), 'fira')

it('RND-003 EXP-002: MathJax 4 locally loads font ranges and serializes independent XML paths', async () => {
  expect(mathJaxSvgEngine.id).toMatch(/^mathjax-4\./)
  const fetch = vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('offline'))
  try {
    for (const tex of [
      '\\mathcal{ABC}',
      '\\mathbb{R} \\to \\mathfrak{g}',
      '\\int_0^1 x^2\\,dx',
      '\\text{A \\& "B" < C}',
      '\\ce{2H2 + O2 -> 2H2O}',
      '\\bbox[2px,border:1px solid red]{x}',
      '\\begin{pmatrix}1&0\\\\0&1\\end{pmatrix}',
    ]) {
      const result = await mathJaxSvgEngine.render({ tex, display: true })
      expect(result.error, tex).toBeUndefined()
      const dom = new JSDOM(result.markup, { contentType: 'image/svg+xml' }).window.document
      expect(dom.documentElement.localName).toBe('svg')
      expect(dom.documentElement.getAttribute('aria-label')).toBe(tex)
      expect(dom.querySelector('title')?.textContent).toBe(tex)
      expect(dom.querySelector('path')).not.toBeNull()
      expect(dom.querySelector('use,image,script,foreignObject,text,a')).toBeNull()
      expect(result.ratio).toBeGreaterThan(0)
    }
    expect(fetch).not.toHaveBeenCalled()
  } finally {
    fetch.mockRestore()
  }
})

it('RND-004: errors remain explicit and macro state cannot leak across formulas', async () => {
  const first = await mathJaxSvgEngine.render({
    tex: '\\def\\privateMacro{x}\\privateMacro',
    display: false,
  })
  expect(first.error).toBeUndefined()
  const next = await mathJaxSvgEngine.render({ tex: '\\privateMacro', display: false })
  expect(next.error).toContain('Undefined control sequence')
  const invalid = await mathJaxSvgEngine.render({ tex: '\\frac{1}{', display: false })
  expect(invalid.error).toContain('brace')
  const xml = new JSDOM(invalid.markup, { contentType: 'image/svg+xml' }).window.document
  expect(xml.querySelector('[data-background]')?.getAttribute('fill')).toBe('none')
})

it.each(['\\label{eq:first}x', '\\ref{eq:first}', '\\eqref{eq:first}'])(
  'EXP-002: rejects unresolved document references: %s',
  async (tex) => {
    await expect(mathJaxSvgEngine.render({ tex, display: true })).rejects.toThrow('references')
  },
)

it('EXP-002 RND-004: unavailable glyphs and active paint references never become successful pictures', async () => {
  // Outside \\text{…}, a character the math font lacks is refused.
  await expect(mathJaxSvgEngine.render({ tex: '日本', display: true })).rejects.toThrow('glyph')
  await expect(
    mathJaxSvgEngine.render({ tex: '\\color{url(https://example.test/paint)}x', display: true }),
  ).rejects.toThrow('content')
})

it.each(['URL(https://example.test/paint)', 'u\\72l(https://example.test/paint)'])(
  'EXP-002: rejects CSS URL paint syntax including escapes: %s',
  async (paint) => {
    await expect(
      mathJaxSvgEngine.render({ tex: `\\color{${paint}}x`, display: true }),
    ).rejects.toThrow('content')
  },
)

it('EXP-002: standalone framing has its own stroke and preserves a deliberate background', async () => {
  const frame = await mathJaxSvgEngine.render({
    tex: '\\begin{array}{|c|}\\hline x\\\\\\hline\\end{array}',
    display: true,
  })
  const frameDoc = new JSDOM(frame.markup, { contentType: 'image/svg+xml' }).window.document
  expect(frameDoc.querySelector('[data-frame],[data-line]')?.getAttribute('stroke-width')).toBe(
    '70',
  )
  const background = await mathJaxSvgEngine.render({ tex: '\\bbox[red]{x}', display: true })
  const bgDoc = new JSDOM(background.markup, { contentType: 'image/svg+xml' }).window.document
  expect(bgDoc.querySelector('[data-bgcolor]')?.getAttribute('fill')).toBe('red')
})

it('RND-003: every pinned font range loads locally and unknown locations fail closed', async () => {
  const font = new LocalNewcmFont()
  await expect(font.loadDynamicFiles()).resolves.toBeDefined()
  await expect(
    font.loadDynamicFile({ extension: 'remote', file: 'https://example.test/font' } as Parameters<
      typeof font.loadDynamicFile
    >[0]),
  ).rejects.toThrow('font range')
})

it.each(['x\u0000', '\ud800', '\udfff', '\ufffe'])(
  'RND-004: refuses invalid XML input without replacing source code units: %j',
  async (tex) => {
    await expect(mathJaxSvgEngine.render({ tex, display: false })).rejects.toThrow('XML text')
  },
)

it('RND-003 THM-001: Fira SVG dimensions and baseline use its own em metrics instead of body ex', async () => {
  const font = new LocalFiraFont(),
    engine = createMathJaxSvgEngine(font, 'fira')
  for (const display of [false, true]) {
    const result = await engine.render({ tex: '\\int_0^1 x^2', display })
    const doc = new JSDOM(result.markup, { contentType: 'image/svg+xml' }).window.document,
      svg = doc.documentElement
    const view = svg.getAttribute('viewBox')?.split(/\s+/).map(Number)
    if (!view?.[2] || !view[3]) throw Error('No SVG viewBox')
    const width = svg.getAttribute('width') ?? '',
      height = svg.getAttribute('height') ?? ''
    expect(width).toMatch(/em$/)
    expect(height).toMatch(/em$/)
    expect(Number.parseFloat(width)).toBeCloseTo(view[2] / 1000, 2)
    expect(Number.parseFloat(height)).toBeCloseTo(view[3] / 1000, 2)
    expect(svg.getAttribute('style')).toContain('em')
    expect(result.markup).not.toMatch(/(?:[\d.])ex\b/)
    expect(Number.parseFloat(width) / Number.parseFloat(height)).toBeCloseTo(result.ratio, 6)
  }
})

it.each([
  ['fira', () => new LocalFiraFont()],
  ['stix2', () => new LocalStix2Font()],
] as const)(
  'RND-003 EXP-001: %s keeps the full equation and right-hand-side glyphs in one standalone SVG',
  async (name, font) => {
    const engine = createMathJaxSvgEngine(font(), name)
    for (const display of [false, true]) {
      for (const [tex, glyphs] of [
        [
          'S(t)=S_0 e^{-t/T}',
          [
            '1D446',
            '28',
            '1D461',
            '29',
            '3D',
            '1D446',
            '30',
            '1D452',
            '2212',
            '1D461',
            '2F',
            '1D447',
          ],
        ],
        ['\\alpha=1/2', ['1D6FC', '3D', '31', '2F', '32']],
      ] as const) {
        const result = await engine.render({ tex, display })
        expect(result.error).toBeUndefined()
        const doc = new JSDOM(result.markup, { contentType: 'image/svg+xml' }).window.document
        expect(doc.querySelectorAll('svg')).toHaveLength(1)
        expect(
          [...doc.querySelectorAll('path[data-c]')].map((path) => path.getAttribute('data-c')),
          `${name} display=${display} ${tex}`,
        ).toEqual(glyphs)
        expect(doc.documentElement.getAttribute('aria-label')).toBe(tex)
        expect(doc.querySelector('title')?.textContent).toBe(tex)
      }
    }
  },
)

it('RND-003: a mark stretched over part of a formula stays inside one picture', async () => {
  for (const tex of ['\\overline{xy}', '\\sqrt[3]{\\overline{xy}}', '\\widehat{abc}']) {
    const result = await mathJaxSvgEngine.render({ tex, display: false })
    expect(result.error, tex).toBeUndefined()
    expect(result.markup.startsWith('<svg'), tex).toBe(true)
  }
})

it('RND-003: words in \\text{…} that the math font lacks are drawn in the font around the formula', async () => {
  const result = await mathJaxSvgEngine.render({ tex: 'x + \\text{日本}', display: false })
  expect(result.error).toBeUndefined()
  expect(result.markup).toMatch(/<text[^>]*font-family="inherit"[^>]*>日本<\/text>/)
  // Each Japanese character takes a full em, as it does in the text around.
  expect(result.ratio).toBeGreaterThan(3)
})

it('RND-003 PRS-002: repeated formulas keep no tag class and still isolate macros, tag forms and looks', async () => {
  const { TagsFactory } = await import('@mathjax/src/js/input/tex/Tags.js')
  const formed = await mathJaxSvgEngine.render({
    tex: '\\newtagform{brackets}[]{[}{]}\\usetagform{brackets}\\newcommand{\\mine}{y}\\mine\\tag{1}',
    display: true,
  })
  expect(formed.error).toBeUndefined()
  for (let index = 0; index < 120; index += 1) {
    const result = await mathJaxSvgEngine.render({ tex: `a_{${index}} + b`, display: false })
    expect(result.error).toBeUndefined()
  }
  // mathtools names one tag class per input; none is kept once its input has been built.
  for (let id = 1; id < 2000; id += 1)
    expect(TagsFactory.create(`MathtoolsTags-${id}`)).not.toHaveProperty('mtFormats')
  expect(TagsFactory.getDefault()).not.toHaveProperty('mtFormats')
  // The tag form and the macro stayed in the formula that made them.
  const used = await mathJaxSvgEngine.render({
    tex: '\\usetagform{brackets}x\\tag{1}',
    display: true,
  })
  expect(used.error).toContain('Undefined tag form')
  expect((await mathJaxSvgEngine.render({ tex: '\\mine', display: false })).error).toContain(
    'Undefined control sequence',
  )
  await expect(mathJaxSvgEngine.render({ tex: '\\label{eq:a}x', display: true })).rejects.toThrow(
    'references',
  )
  // Each formula's look is its own.
  const regular = await mathJaxSvgEngine.render({ tex: '\\text{w}', display: false })
  const bold = await mathJaxSvgEngine.render({
    tex: '\\text{w}',
    display: false,
    look: { bold: true, face: 'serif' },
  })
  expect(bold.markup).not.toBe(regular.markup)
  expect((await mathJaxSvgEngine.render({ tex: '\\text{w}', display: false })).markup).toBe(
    regular.markup,
  )
})
