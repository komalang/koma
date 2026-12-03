// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest'
import { fitSlots, overflows } from './fit'

afterEach(() => {
  document.body.replaceChildren()
  vi.restoreAllMocks()
})

function fixture(content = 'Title', appearance = '') {
  const root = document.createElement('div')
  root.className = 'fit-fixture'
  root.innerHTML = `<style>.fit-fixture .koma { font-size: 40px; }</style>
    <section class="slide"><div class="box koma" data-tag="title" style="${appearance}">${content}</div></section>`
  document.body.append(root)
  const slot = root.querySelector<HTMLElement>('.koma')
  const page = root.querySelector<HTMLElement>('.slide')
  if (!slot || !page) throw Error('Missing fixture')
  let height = 50
  Object.defineProperties(slot, {
    clientHeight: { get: () => 100 },
    scrollHeight: { get: () => height },
  })
  page.getBoundingClientRect = () => DOMRect.fromRect({ x: 0, y: 0, width: 240, height: 300 })
  slot.getBoundingClientRect = () => DOMRect.fromRect({ x: 10, y: 10, width: 200, height: 100 })
  return {
    root,
    slot,
    scrollHeight: (value: number) => {
      height = value
    },
  }
}

it('LYT-017, LANG-014: fitting preserves an authored size and priority when no shrink is needed', () => {
  const { root, slot } = fixture('Short', 'font-size: 96px !important; color: blue')
  fitSlots(root)
  expect(slot.style.fontSize).toBe('96px')
  expect(slot.style.getPropertyPriority('font-size')).toBe('important')
  expect(slot.style.color).toBe('blue')
  expect(slot.dataset.fit).toBeUndefined()
})

it('LYT-017: repeated fitting restores the authored size after the overflow ends', () => {
  const { root, slot, scrollHeight } = fixture('Long', 'font-size: 96px !important; color: blue')
  scrollHeight(200)
  fitSlots(root)
  expect(Number.parseFloat(slot.style.fontSize)).toBe(48)
  expect(slot.dataset.fit).toBe('0.500')
  scrollHeight(50)
  fitSlots(root)
  expect(slot.style.fontSize).toBe('96px')
  expect(slot.style.getPropertyPriority('font-size')).toBe('important')
  expect(slot.style.color).toBe('blue')
  expect(slot.dataset.fit).toBeUndefined()
})

it('LYT-017: placeholder-only scroll extent does not shrink an empty authored element', () => {
  const { slot, scrollHeight } = fixture('')
  scrollHeight(106)
  expect(overflows(slot)).toBe(false)
})

it('LYT-017: aligned block geometry inside the frame is not overflow from rounded scroll extent', () => {
  const { slot, scrollHeight } = fixture('<h2>Short</h2>')
  const child = slot.firstElementChild as HTMLElement
  child.getBoundingClientRect = () => DOMRect.fromRect({ x: 10, y: 30, width: 180, height: 80 })
  child.style.lineHeight = '80px'
  Object.defineProperties(child, { clientHeight: { value: 80 }, scrollHeight: { value: 92 } })
  const range = document.createRange()
  range.getClientRects = () =>
    [DOMRect.fromRect({ width: 80, height: 90 })] as unknown as DOMRectList
  vi.spyOn(document, 'createRange').mockReturnValue(range)
  scrollHeight(102)
  expect(overflows(slot)).toBe(false)
})

it('LYT-017: real block overflow remains detectable even when the scroll extent is unchanged', () => {
  const { slot, scrollHeight } = fixture('<h2>Long</h2>')
  const child = slot.firstElementChild as HTMLElement
  child.getBoundingClientRect = () => DOMRect.fromRect({ x: 10, y: 30, width: 180, height: 100 })
  scrollHeight(100)
  expect(overflows(slot)).toBe(true)
})

it('LYT-017: direct text with excessive scroll extent still overflows', () => {
  const { slot, scrollHeight } = fixture('Long')
  scrollHeight(200)
  expect(overflows(slot)).toBe(true)
})

it('LYT-017, LANG-014: redraw on a reused editor slot replaces the fitting baseline', () => {
  const { root, slot, scrollHeight } = fixture('Long', 'font-size: 96px')
  scrollHeight(200)
  fitSlots(root)
  expect(slot.style.fontSize).toBe('48px')
  // redraw takes all fresh attributes, including removal of the transient fit marker.
  slot.removeAttribute('data-fit')
  slot.setAttribute('style', 'font-size: 48px; color: red')
  scrollHeight(50)
  fitSlots(root)
  expect(slot.style.fontSize).toBe('48px')
  expect(slot.style.color).toBe('red')
})

it('LYT-017, LANG-014: fitting restores authored size tokens without removing unrelated style', () => {
  const { root, slot, scrollHeight } = fixture(
    'Long',
    '--koma-h1-size: 80px !important; color: blue',
  )
  scrollHeight(200)
  fitSlots(root)
  expect(slot.style.getPropertyValue('--koma-h1-size')).toBe('40px')
  scrollHeight(50)
  fitSlots(root)
  expect(slot.style.getPropertyValue('--koma-h1-size')).toBe('80px')
  expect(slot.style.getPropertyPriority('--koma-h1-size')).toBe('important')
  expect(slot.style.fontSize).toBe('')
  expect(slot.style.color).toBe('blue')
})

it('LYT-017: overflowing text in a constrained nested block remains detectable', () => {
  const { slot, scrollHeight } = fixture('<div>Long</div>')
  const child = slot.firstElementChild as HTMLElement
  child.getBoundingClientRect = () => DOMRect.fromRect({ x: 10, y: 30, width: 180, height: 60 })
  Object.defineProperties(child, { clientHeight: { value: 60 }, scrollHeight: { value: 120 } })
  scrollHeight(120)
  expect(overflows(slot)).toBe(true)
})

it('LYT-017: a fitting heading cannot hide overflowing direct text or an inline sibling', () => {
  for (const content of ['<h2>Fits</h2>More', '<h2>Fits</h2><span>More</span>']) {
    const { slot, scrollHeight } = fixture(content)
    const child = slot.firstElementChild as HTMLElement
    child.getBoundingClientRect = () => DOMRect.fromRect({ x: 10, y: 20, width: 180, height: 50 })
    scrollHeight(200)
    expect(overflows(slot)).toBe(true)
  }
})

it('LYT-017: wrapped lines in a constrained heading remain overflow', () => {
  const { slot, scrollHeight } = fixture('<h2>Long wrapped text</h2>')
  const child = slot.firstElementChild as HTMLElement
  child.style.lineHeight = '60px'
  child.getBoundingClientRect = () => DOMRect.fromRect({ x: 10, y: 20, width: 180, height: 60 })
  Object.defineProperties(child, { clientHeight: { value: 60 }, scrollHeight: { value: 120 } })
  const range = document.createRange()
  range.getClientRects = () =>
    [
      DOMRect.fromRect({ y: 20, width: 80, height: 65 }),
      DOMRect.fromRect({ y: 80, width: 80, height: 65 }),
    ] as unknown as DOMRectList
  vi.spyOn(document, 'createRange').mockReturnValue(range)
  scrollHeight(130)
  expect(overflows(slot)).toBe(true)
})

it('LYT-017: an empty media sibling never takes the single-heading exception', () => {
  const { slot, scrollHeight } = fixture('<h2>Fits</h2><img src="example.svg">')
  scrollHeight(200)
  expect(overflows(slot)).toBe(true)
})

it('LYT-017: a source-range span cannot hide text beside it inside a heading', () => {
  const { slot, scrollHeight } = fixture(
    '<h2>More<span data-from="0" data-to="4">Fits</span>More</h2>',
  )
  const child = slot.firstElementChild as HTMLElement
  const span = child.firstElementChild as HTMLElement
  for (const element of [child, span])
    element.style.cssText = 'font-size:40px;font-family:Arial;font-weight:400;line-height:80px'
  child.getBoundingClientRect = () => DOMRect.fromRect({ x: 10, y: 20, width: 180, height: 80 })
  Object.defineProperty(child, 'clientHeight', { value: 80 })
  const range = document.createRange()
  range.getClientRects = () =>
    [DOMRect.fromRect({ width: 80, height: 85 })] as unknown as DOMRectList
  vi.spyOn(document, 'createRange').mockReturnValue(range)
  scrollHeight(200)
  expect(overflows(slot)).toBe(true)
})

it('LYT-017: fragments on one heading line do not count as extra wrapped lines', () => {
  const { slot, scrollHeight } = fixture('<h2>Two lines with a trailing space fragment</h2>')
  const heading = slot.firstElementChild as HTMLElement
  heading.style.lineHeight = '40px'
  heading.getBoundingClientRect = () => DOMRect.fromRect({ x: 10, y: 20, width: 180, height: 80 })
  Object.defineProperty(heading, 'clientHeight', { value: 80 })
  const range = document.createRange()
  range.getClientRects = () =>
    [
      DOMRect.fromRect({ x: 10, y: 20, width: 160, height: 45 }),
      DOMRect.fromRect({ x: 170, y: 20, width: 5, height: 45 }),
      DOMRect.fromRect({ x: 10, y: 60, width: 100, height: 45 }),
    ] as unknown as DOMRectList
  vi.spyOn(document, 'createRange').mockReturnValue(range)
  scrollHeight(102)
  expect(overflows(slot)).toBe(false)
  // A genuine third line still exceeds the same two-line heading.
  range.getClientRects = () =>
    [20, 60, 100].map((y) =>
      DOMRect.fromRect({ x: 10, y, width: 100, height: 45 }),
    ) as unknown as DOMRectList
  expect(overflows(slot)).toBe(true)
})

it.each([0.4, 1])('LYT-017: the same two-pixel overflow is detected at page scale %s', (scale) => {
  const { root, slot, scrollHeight } = fixture('<h2>Two heading lines</h2>')
  const page = root.querySelector<HTMLElement>('.slide')
  const heading = slot.firstElementChild as HTMLElement
  if (!page) throw Error('Missing page')
  Object.defineProperty(page, 'offsetWidth', { value: 240 })
  page.getBoundingClientRect = () => DOMRect.fromRect({ width: 240 * scale, height: 300 * scale })
  slot.getBoundingClientRect = () =>
    DOMRect.fromRect({ x: 10 * scale, y: 10 * scale, width: 200 * scale, height: 100 * scale })
  heading.style.lineHeight = '51px'
  heading.getBoundingClientRect = () =>
    DOMRect.fromRect({ x: 10 * scale, y: 10 * scale, width: 180 * scale, height: 102 * scale })
  Object.defineProperty(heading, 'clientHeight', { value: 102 })
  const range = document.createRange()
  range.getClientRects = () =>
    [10, 61].map((y) =>
      DOMRect.fromRect({ y: y * scale, width: 80 * scale, height: 55 * scale }),
    ) as unknown as DOMRectList
  vi.spyOn(document, 'createRange').mockReturnValue(range)
  scrollHeight(102)
  expect(overflows(slot)).toBe(true)
})

it('LYT-017: an auto-height free [box:] does not treat subscript scroll overhang as overflow', () => {
  const root = document.createElement('div')
  root.className = 'fit-fixture'
  root.innerHTML = `<style>.fit-fixture .koma { font-size: 30px; }</style>
    <section class="slide"><div class="box koma" data-tag="box" style="font-size: 30px"><p>Drive term: Q<span class="sub">A</span> microwave</p></div></section>`
  document.body.append(root)
  const slot = root.querySelector<HTMLElement>('.koma')
  const page = root.querySelector<HTMLElement>('.slide')
  const child = slot?.querySelector<HTMLElement>('p')
  if (!slot || !page || !child) throw Error('Missing box fixture')
  Object.defineProperties(slot, { clientHeight: { value: 42 }, scrollHeight: { value: 46 } })
  page.getBoundingClientRect = () => DOMRect.fromRect({ x: 0, y: 0, width: 1920, height: 1080 })
  slot.getBoundingClientRect = () => DOMRect.fromRect({ x: 96, y: 626, width: 1017, height: 42 })
  child.getBoundingClientRect = () => DOMRect.fromRect({ x: 96, y: 626, width: 1017, height: 42 })

  fitSlots(root)
  expect(overflows(slot)).toBe(false)
  expect(slot.dataset.fit).toBeUndefined()
  expect(slot.style.fontSize).toBe('30px')

  // A nested free [box:] without `.box` also sizes to content (LYT-017).
  slot.className = 'koma'
  slot.setAttribute('data-free', '')
  expect(overflows(slot)).toBe(false)

  // A fixed-height [box:] with the same scroll overflow still triggers fitting (LYT-017).
  slot.className = 'box koma'
  slot.removeAttribute('data-free')
  slot.setAttribute('data-fixed-box-height', '')
  slot.style.height = '42px'
  expect(overflows(slot)).toBe(true)

  // A flow-placed (non-free) [box:] inside a constrained container still triggers fitting (LYT-017).
  slot.className = 'koma'
  slot.removeAttribute('data-fixed-box-height')
  slot.style.height = ''
  expect(overflows(slot)).toBe(true)
})
