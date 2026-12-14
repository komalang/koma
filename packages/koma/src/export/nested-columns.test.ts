// @vitest-environment jsdom
import JSZip from 'jszip'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { readCsvTable } from '../core/lang/semantics/charts/csv'
import { buildDeck } from '../core/model/deck'
import { renderSlide } from '../render/slide'
import { measureSlides } from './measure'
import { columnParts } from './nested-columns'
import { buildPptx } from './pptx/pptx'
import { PptxLimitError } from './pptx/pptx-limit'

const fonts = Object.getOwnPropertyDescriptor(document, 'fonts')
const animations = Object.getOwnPropertyDescriptor(Element.prototype, 'getAnimations')
const source = [
  '[box #outer x=100px y=200px w=800px h=500px style="background-color:#eeeeee;border-width:2px;border-style:solid;border-color:#445566":',
  '  Before',
  '',
  '  [col #left:',
  '    [box #lefttext style="color:#112233;font-size:24px": Left **bold**]',
  '    [row #upper: Upper]',
  '    [row #lower: Lower]',
  '  ]',
  '  [col #right step=1: Right]',
  '',
  '  After',
  ']',
  '"""',
  'SPEAKER_SECRET',
  '"""',
  '',
].join('\n')
const rectangles: Record<string, number[]> = {
  outer: [100, 200, 800, 500],
  left: [120, 260, 360, 320],
  lefttext: [120, 260, 360, 40],
  upper: [120, 320, 360, 100],
  lower: [120, 440, 360, 100],
  right: [500, 260, 380, 320],
}
const textY: Record<string, number> = {
  Before: 220,
  'Left bold': 260,
  Upper: 320,
  Lower: 440,
  Right: 260,
  After: 650,
}
beforeEach(() => {
  Object.defineProperty(document, 'fonts', {
    configurable: true,
    value: { ready: Promise.resolve(), load: vi.fn(async () => []) },
  })
  vi.stubGlobal(
    'getComputedStyle',
    new Proxy(window.getComputedStyle.bind(window), {
      apply(fn, _this, args) {
        const result = Reflect.apply(fn, window, [args[0]])
        // jsdom does not normalize these initial values like a browser. This fixture
        // supplies the declared no-effect defaults; geometry remains an explicit API double.
        return new Proxy(result, {
          get(target, key) {
            if (key === 'getPropertyValue')
              return (property: string) =>
                ['text-shadow', 'box-shadow', 'background-image'].includes(property)
                  ? args[0].style?.getPropertyValue(property) || 'none'
                  : target.getPropertyValue(property)
            const value = Reflect.get(target, key)
            return typeof value === 'function' ? value.bind(target) : value
          },
        })
      },
    }),
  )
  Object.defineProperty(Element.prototype, 'getAnimations', { configurable: true, value: () => [] })
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
    if (this.classList.contains('slide')) return new DOMRect(1000, 2000, 1920, 1080)
    const own = rectangles[this.id]
    if (own) return new DOMRect(1000 + (own[0] ?? 0), 2000 + (own[1] ?? 0), own[2], own[3])
    const parent = this.parentElement?.closest('[id]')
    const base = rectangles[parent?.id ?? ''] ?? [100, 200, 800, 500]
    const y = textY[this.textContent?.trim() ?? ''] ?? base[1] ?? 0
    return new DOMRect(1000 + (base[0] ?? 0), 2000 + y, base[2] ?? 800, 30)
  })
  vi.spyOn(Element.prototype, 'getClientRects').mockImplementation(function (this: Element) {
    return [this.getBoundingClientRect()] as unknown as DOMRectList
  })
  for (const [key, index] of [
    ['offsetLeft', 0],
    ['offsetTop', 1],
    ['offsetWidth', 2],
    ['offsetHeight', 3],
  ] as const)
    vi.spyOn(HTMLElement.prototype, key, 'get').mockImplementation(function (this: HTMLElement) {
      return rectangles[this.id]?.[index] ?? (index > 1 ? 100 : 0)
    })
  const style = document.createElement('style')
  style.textContent =
    '.slide,.slide *{text-shadow:none;box-shadow:none;background-image:none}.slide #outer{padding:20px}.slide,.slide p,.slide td,.slide th{font-family:Arial;font-size:32px;line-height:38px;color:#111111}.slide #lefttext p{font-family:Georgia;font-size:24px;line-height:28px;color:#112233}.slide strong{font-weight:700}'
  document.head.append(style)
})
afterEach(() => {
  vi.restoreAllMocks()
  if (animations) Object.defineProperty(Element.prototype, 'getAnimations', animations)
  else Reflect.deleteProperty(Element.prototype, 'getAnimations')
  vi.unstubAllGlobals()
  document.head.querySelectorAll('style').forEach((node) => {
    node.remove()
  })
  document.body.replaceChildren()
  if (fonts) Object.defineProperty(document, 'fonts', fonts)
  else Reflect.deleteProperty(document, 'fonts')
})
it('EXP-002 LANG-023: nested rows/columns measure as independent editable frames with no duplicated parent text', async () => {
  const deck = buildDeck(source, undefined),
    before = structuredClone(deck)
  expect(deck.findings).toEqual([])
  const measured = await measureSlides(deck, {})
  const text = measured[0]?.frames.flatMap((frame) =>
    frame.paragraphs.flatMap((p) => p.runs.map((r) => r.text).join('')),
  )
  expect(text).toEqual(['Before', 'Left bold', 'Upper', 'Lower', 'Right', 'After'])
  const right = measured[0]?.frames.find((frame) =>
    frame.paragraphs.some((p) => p.runs.some((r) => r.text === 'Right')),
  )
  expect(right).toMatchObject({ x: 500, y: 260, w: 380, h: 320, r: 0 })
  const blob = await buildPptx(measured, deck.page),
    zip = await JSZip.loadAsync(await blob.arrayBuffer())
  const xml = await zip.file('ppt/slides/slide1.xml')?.async('string')
  expect(xml).toBeDefined()
  expect(xml).not.toMatch(/NaN|Infinity/)
  for (const word of ['Before', 'Left ', 'bold', 'Upper', 'Lower', 'Right', 'After'])
    expect(xml?.split(`<a:t>${word}</a:t>`)).toHaveLength(2)
  const doc = new DOMParser().parseFromString(xml ?? '', 'application/xml')
  const shape = [...doc.getElementsByTagName('p:sp')].find((node) =>
    node.textContent?.includes('Right'),
  )
  expect(shape?.getElementsByTagName('a:off')[0]?.getAttribute('x')).toBe(String(500 * 9525))
  expect(shape?.getElementsByTagName('a:off')[0]?.getAttribute('y')).toBe(String(260 * 9525))
  expect(shape?.getElementsByTagName('a:ext')[0]?.getAttribute('cx')).toBe(String(380 * 9525))
  expect(xml).not.toContain('SPEAKER_SECRET')
  expect(await zip.file('ppt/notesSlides/notesSlide1.xml')?.async('string')).toContain(
    'SPEAKER_SECRET',
  )
  expect(xml).toContain('112233')
  expect(xml).toContain('EEEEEE')
  expect(xml).toContain('445566')
  expect(xml).toContain('b="1"')
  expect(xml).toContain('sz="1800"')
  expect(xml).toContain('sz="2400"')
  expect(xml).toContain('typeface="Georgia"')
  expect(await zip.file('ppt/slides/_rels/slide1.xml.rels')?.async('string')).toContain(
    'slideLayout',
  )
  expect(deck).toEqual(before)
})

const REFUSED = {
  circle: 'a shape inside a column',
  line: 'a shape inside a column',
  transform: 'transformed columns',
  position: 'a freely placed element inside a column',
  order: 'reordered content inside a column',
  clipping: 'clipped columns',
} as const

/** The nested fixture, rendered, with the left column's text box to put content in. */
function nested() {
  const deck = buildDeck(source, undefined),
    slide = deck.slides[0]
  if (!slide) throw Error('Missing slide')
  document.body.innerHTML = renderSlide(slide)
  const root = document.getElementById('outer'),
    child = document.getElementById('lefttext')
  if (!root || !child) throw Error('Missing nested fixture')
  return { root, child }
}

it.each(Object.keys(REFUSED) as (keyof typeof REFUSED)[])(
  'EXP-002 CLI-007: nested %s remains explicitly refused rather than flattened, naming page and what',
  (kind) => {
    const { root, child } = nested()
    if (kind === 'circle') child.innerHTML = '<div class="koma box" data-tag="shape"></div>'
    if (kind === 'line') child.innerHTML = '<div class="koma box" data-tag="line"></div>'
    if (kind === 'transform') child.style.transform = 'scale(.5)'
    if (kind === 'position') child.style.position = 'absolute'
    if (kind === 'order') child.style.order = '2'
    if (kind === 'clipping') {
      child.style.clipPath = 'circle(50%)'
    }
    let refused: unknown
    try {
      columnParts(root, 1)
    } catch (error) {
      refused = error
    }
    expect(refused).toBeInstanceOf(PptxLimitError)
    expect(refused).toMatchObject({ page: 1, what: REFUSED[kind], keep: 'HTML or PDF' })
    expect((refused as Error).message).toBe(
      `PowerPoint cannot hold page 1: ${REFUSED[kind]}. Use HTML or PDF.`,
    )
  },
)

const CARRIED = {
  picture: '<p><img src="data:image/png;base64,AA==" alt="A picture"></p>',
  figure:
    '<figure class="koma-figure"><div class="koma-figure-media"><img src="data:image/png;base64,AA==" style="position:absolute"></div><figcaption>Caption</figcaption></figure>',
  table: '<table><tr><td>Data</td></tr></table>',
  math: '<p>Area <span class="math-inline">x</span></p><div class="math-display"><svg><g style="transform:scale(2)"><path/></g></svg></div>',
  diagram:
    '<span class="diagram"><svg style="overflow:hidden"><defs></defs><g style="transform:scale(-1)"></g></svg></span>',
  code: '<pre><code>x = 1</code></pre>',
} as const

it.each(Object.keys(CARRIED) as (keyof typeof CARRIED)[])(
  'EXP-002: a %s inside a column is measured in its column frame, not refused',
  (kind) => {
    const { root, child } = nested()
    child.innerHTML = CARRIED[kind]
    const parts = columnParts(root, 1)
    const content = child.firstElementChild
    expect(content).not.toBeNull()
    expect(parts?.some((part) => !part.decoration && part.element.contains(content))).toBe(true)
  },
)

it('EXP-002: ordinary single text frames keep their existing measurement and editable output', async () => {
  const deck = buildDeck('[box #outer x=100px y=200px w=800px h=500px: Single]\n', undefined)
  const measured = await measureSlides(deck, {})
  const frames = measured[0]?.frames.filter((frame) =>
    frame.paragraphs.some((p) => p.runs.some((r) => r.text === 'Single')),
  )
  expect(frames).toHaveLength(1)
  expect(frames?.[0]).toMatchObject({ x: 100, y: 200, w: 800, h: 500 })
  const blob = await buildPptx(measured, deck.page),
    zip = await JSZip.loadAsync(await blob.arrayBuffer())
  expect(await zip.file('ppt/slides/slide1.xml')?.async('string')).toContain('<a:t>Single</a:t>')
})

it('EXP-002 AST-007: independent image and native CSV table output remains available beside nested text', async () => {
  const decode = Object.getOwnPropertyDescriptor(HTMLImageElement.prototype, 'decode')
  Object.defineProperty(HTMLImageElement.prototype, 'decode', {
    configurable: true,
    value: async () => {},
  })
  vi.spyOn(HTMLImageElement.prototype, 'naturalWidth', 'get').mockReturnValue(1)
  vi.spyOn(HTMLImageElement.prototype, 'naturalHeight', 'get').mockReturnValue(1)
  rectangles.photo = [1100, 100, 400, 200]
  rectangles.data = [1100, 400, 400, 100]
  try {
    const text =
      source +
      '[figure #photo x=1100px y=100px w=400px h=200px:\n  [image src="assets/pixel.png" alt="Pixel":]\n  Picture\n]\n[table #data src="assets/results.csv" x=1100px y=400px w=400px h=100px: Results]\n'
    const deck = buildDeck(text, undefined)
    expect(deck.findings).toEqual([])
    const images = new Map([
      [
        'assets/pixel.png',
        'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jAo0AAAAASUVORK5CYII=',
      ],
    ])
    const tables = new Map([
      ['assets/results.csv', readCsvTable(new TextEncoder().encode('Name,Value\nA,1\n'))],
    ])
    const measured = await measureSlides(deck, { images, tables })
    expect(measured[0]?.images).toHaveLength(1)
    expect(measured[0]?.frames.flatMap((frame) => frame.tables ?? [])).toHaveLength(1)
    const blob = await buildPptx(measured, deck.page),
      zip = await JSZip.loadAsync(await blob.arrayBuffer())
    const xml = await zip.file('ppt/slides/slide1.xml')?.async('string')
    expect(xml).toContain('<a:tbl>')
    expect(xml).toContain('<a:t>Name</a:t>')
    expect(xml).toContain('<a:t>Value</a:t>')
    expect(xml).toContain('<p:pic>')
    expect(xml).not.toMatch(/NaN|Infinity|SPEAKER_SECRET/)
    const relationships = await zip.file('ppt/slides/_rels/slide1.xml.rels')?.async('string')
    const rels = new DOMParser().parseFromString(relationships ?? '', 'application/xml')
    const image = [...rels.getElementsByTagName('Relationship')].find((node) =>
      node.getAttribute('Type')?.endsWith('/image'),
    )
    const target = image?.getAttribute('Target')
    expect(target).toBeDefined()
    expect(zip.file(`ppt/${target?.replace('../', '')}`)).not.toBeNull()
  } finally {
    delete rectangles.photo
    delete rectangles.data
    if (decode) Object.defineProperty(HTMLImageElement.prototype, 'decode', decode)
    else Reflect.deleteProperty(HTMLImageElement.prototype, 'decode')
  }
})

it.each(['fixed', 'sticky'])(
  'EXP-002: computed %s nested positioning is rejected by the actual measurement/export path',
  async (position) => {
    const deck = buildDeck(source, undefined)
    const before = structuredClone(deck)
    const sheet = document.createElement('style')
    sheet.textContent = `#lefttext { position: ${position}; }`
    document.head.append(sheet)
    const output = async () => buildPptx(await measureSlides(deck, {}), deck.page)
    await expect(output()).rejects.toMatchObject({
      code: 'pptx-limit',
      page: 1,
      what: 'a freely placed element inside a column',
    })
    expect(deck).toEqual(before)
  },
)

it('EXP-002: supported body and free-box tables remain native once, without duplicated cell text', async () => {
  const text = [
    '[title: Counts]',
    '[main:',
    '| Lamp | Nights |',
    '| :--- | ---: |',
    '| Warm | 61 |',
    '',
    'Beside it.',
    ']',
    '[box x=1200px y=700px w=500px:',
    '| Box | Cell |',
    '| --- | --- |',
    '| A | B |',
    ']',
    '',
  ].join('\n')
  const deck = buildDeck(text, undefined)
  const before = structuredClone(deck)
  const measured = await measureSlides(deck, {})
  const blob = await buildPptx(measured, deck.page)
  const zip = await JSZip.loadAsync(await blob.arrayBuffer())
  const slide = await zip.file('ppt/slides/slide1.xml')?.async('string')
  expect(slide?.match(/<a:tbl>/g)).toHaveLength(2)
  const tables = slide?.match(/<a:tbl>.*?<\/a:tbl>/gs) ?? []
  expect(tables[0]).toContain('<a:t>Lamp</a:t>')
  expect(tables[0]).toContain('<a:t>Nights</a:t>')
  expect(tables[0]).toContain('<a:t>Warm</a:t>')
  expect(tables[0]).toContain('<a:t>61</a:t>')
  expect(tables[1]).toContain('<a:t>Box</a:t>')
  expect(tables[1]).toContain('<a:t>Cell</a:t>')
  expect(tables[1]).toContain('<a:t>A</a:t>')
  expect(tables[1]).toContain('<a:t>B</a:t>')
  const outside = [
    ...(slide ?? '').replace(/<a:tbl>.*?<\/a:tbl>/gs, '').matchAll(/<a:t>([^<]*)<\/a:t>/g),
  ].map(([, text]) => text)
  expect(outside).toContain('Beside it.')
  for (const cell of ['Lamp', 'Warm', 'Box', 'A']) expect(outside).not.toContain(cell)
  expect(deck).toEqual(before)
})
