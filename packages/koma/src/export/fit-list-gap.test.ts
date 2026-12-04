// @vitest-environment jsdom
import { afterEach, expect, it } from 'vitest'
import { atFullTextSize, fitSlots } from '../render/fit'
import { hasTightenableGaps } from '../render/text/text-gaps'
import { fittedTextIn } from './text-fit-diagnostics'

afterEach(() => document.body.replaceChildren())

const LIST = '<ul><li>One</li><li>Two</li><li>Three</li></ul>'

/**
 * A body slot 100 px tall whose text is `text` px tall at full size, plus `gaps` px of list gap
 * at the wide value, none at the tight one, in between as the gap is taken down; all of it
 * scaled with the text's size.
 */
function fixture(text: number, gaps: number, tokens = '', content = LIST) {
  const root = document.createElement('div')
  root.innerHTML = `<style>.koma { font-size: 40px; ${tokens} }</style>
    <section class="slide"><div class="box koma" data-tag="main">${content}</div></section>`
  document.body.append(root)
  const slot = root.querySelector<HTMLElement>('.koma')
  const page = root.querySelector<HTMLElement>('.slide')
  if (!slot || !page) throw Error('Missing fixture')
  const tried: { gap: number; size: number }[] = []
  const measured = { text }
  Object.defineProperties(slot, {
    clientHeight: { get: () => 100 },
    scrollHeight: {
      get: () => {
        const gap = Number.parseFloat(slot.style.getPropertyValue('--list-gap-share') || '1')
        const size = Number.parseFloat(slot.style.fontSize || '40') / 40
        tried.push({ gap, size })
        return size * (measured.text + gaps * gap)
      },
    },
  })
  page.getBoundingClientRect = () => DOMRect.fromRect({ x: 0, y: 0, width: 400, height: 400 })
  slot.getBoundingClientRect = () => DOMRect.fromRect({ x: 10, y: 10, width: 200, height: 100 })
  return { root, slot, tried, measured }
}

const GAPS = '--koma-item-gap: 1.2em; --koma-item-gap-min: 0.35em;'

it('LYT-017: a list that runs out closes its gap up before its text is made smaller', () => {
  const { root, slot, tried } = fixture(80, 60, GAPS)
  fitSlots(root)
  const share = Number(slot.dataset.fitGap)
  // 80 + 60 × share fits 100, with overflow's one pixel to spare, up to 0.35 of the way.
  expect(share).toBeGreaterThan(0.33)
  expect(share).toBeLessThanOrEqual(0.35)
  expect(Number(slot.style.getPropertyValue('--list-gap-share'))).toBeCloseTo(share, 2)
  // The text keeps its size: no fit mark, no size written, nothing for text-shrunk to say.
  expect(slot.dataset.fit).toBeUndefined()
  expect(slot.style.fontSize).toBe('')
  expect(fittedTextIn(root)).toEqual([])
  expect(tried.every(({ size }) => size === 1)).toBe(true)
})

it('LYT-017: the text is made smaller only once the gap is as tight as it goes', () => {
  const { root, slot, tried } = fixture(125, 60, GAPS)
  fitSlots(root)
  expect(slot.dataset.fitGap).toBe('0.000')
  expect(slot.style.getPropertyValue('--list-gap-share')).toBe('0')
  // 125 × size fits 100, with one pixel to spare, at 0.808 of the size.
  const share = Number(slot.dataset.fit)
  expect(share).toBeGreaterThan(0.79)
  expect(share).toBeLessThanOrEqual(0.808)
  // Every size tried was tried at the tight gap.
  expect(tried.filter(({ size }) => size < 1).every(({ gap }) => gap === 0)).toBe(true)
})

it('LYT-017: a theme that sets the wide and tight gaps the same keeps its gap', () => {
  const { root, slot } = fixture(80, 60, '--koma-item-gap: 0.5em; --koma-item-gap-min: 0.5em;')
  fitSlots(root)
  expect(slot.dataset.fitGap).toBeUndefined()
  expect(slot.style.getPropertyValue('--list-gap-share')).toBe('')
  // 140 × size fits 100 at 5/7 of the size.
  expect(Number(slot.dataset.fit)).toBeLessThan(0.72)
})

it('LYT-017: text with no list gaps goes straight to being made smaller', () => {
  const { root, slot } = fixture(80, 60, GAPS, '<p>One paragraph</p>')
  fitSlots(root)
  expect(slot.dataset.fitGap).toBeUndefined()
  expect(slot.dataset.fit).toBeDefined()
})

it('LANG-017 LYT-017: a list under a heading closes its gap up before its text is made smaller', () => {
  const { root, slot } = fixture(
    80,
    60,
    GAPS,
    '<h3 class="heading heading-1">Lamps</h3><ul><li>Warm lamp</li></ul>',
  )
  fitSlots(root)
  expect(slot.dataset.fitGap).toBeDefined()
  expect(slot.dataset.fit).toBeUndefined()
})

it('LYT-017: the gap goes back to wide when the text fits again', () => {
  const { root, slot, measured } = fixture(80, 60, GAPS)
  slot.style.color = 'blue'
  fitSlots(root)
  expect(slot.dataset.fitGap).toBeDefined()
  measured.text = 20
  fitSlots(root)
  expect(slot.dataset.fitGap).toBeUndefined()
  expect(slot.style.getPropertyValue('--list-gap-share')).toBe('')
  expect(slot.style.color).toBe('blue')
})

it('CLI-008, LYT-017: the room text needs at full size is measured with its gap as tight as it goes', () => {
  const { root, slot } = fixture(125, 60, GAPS)
  fitSlots(root)
  const seen = atFullTextSize(slot, () => ({
    gap: slot.style.getPropertyValue('--list-gap-share'),
    size: slot.style.fontSize,
  }))
  expect(seen).toEqual({ gap: '0', size: '' })
  // And the fitting is put back afterwards.
  expect(slot.style.getPropertyValue('--list-gap-share')).toBe('0')
  expect(slot.dataset.fit).toBeDefined()
})

/**
 * A body whose rows share its height by weight (LANG-023): the body holds its rows, so only the
 * first row's list runs out, of the row itself. `rowText` and `rowGaps` are as in `fixture`.
 */
function rowFixture(rowText: number, rowGaps: number) {
  const root = document.createElement('div')
  root.innerHTML = `<style>.koma { font-size: 40px; ${GAPS} }</style>
    <section class="slide"><div class="box koma-splits koma" data-tag="main" data-from="0">
      <div class="koma-split" data-axis="y">
        <div class="koma" data-tag="row" data-from="7">${LIST}</div>
        <div class="koma-splits koma" data-tag="row" data-from="60"><p>Figures</p></div>
      </div>
    </div></section>`
  document.body.append(root)
  const [body, row] = [...root.querySelectorAll<HTMLElement>('.koma')] as [HTMLElement, HTMLElement]
  const page = root.querySelector<HTMLElement>('.slide') as HTMLElement
  const share = (el: HTMLElement) => {
    for (let at: HTMLElement | null = el; at; at = at.parentElement) {
      const value = at.style.getPropertyValue('--list-gap-share')
      if (value) return Number.parseFloat(value)
    }
    return 1
  }
  const size = (el: HTMLElement) => {
    for (let at: HTMLElement | null = el; at; at = at.parentElement)
      if (at.style.fontSize) return Number.parseFloat(at.style.fontSize) / 40
    return 1
  }
  for (const [el, height] of [
    [body, 400],
    [row, 100],
  ] as const) {
    Object.defineProperty(el, 'clientHeight', { get: () => height })
    el.getBoundingClientRect = () => DOMRect.fromRect({ x: 10, y: 10, width: 200, height })
  }
  const rowHeight = () => size(row) * (rowText + rowGaps * share(row))
  Object.defineProperty(row, 'scrollHeight', { get: rowHeight })
  // The split holds the rows where the body draws them.
  const split = root.querySelector<HTMLElement>('.koma-split') as HTMLElement
  split.getBoundingClientRect = () => DOMRect.fromRect({ x: 10, y: 10, width: 200, height: 400 })
  // The rows are as tall as their weights make them; the body runs out only by what its first
  // row's text reaches past that row, as the last row's would.
  Object.defineProperty(body, 'scrollHeight', {
    get: () => 400 + Math.max(0, rowHeight() - 100),
  })
  page.getBoundingClientRect = () => DOMRect.fromRect({ x: 0, y: 0, width: 400, height: 600 })
  return { root, body, row }
}

it('LYT-017: a list that runs out of a row in a body closes its gap up in the row', () => {
  const { root, body, row } = rowFixture(80, 60)
  fitSlots(root)
  expect(Number(row.dataset.fitGap)).toBeGreaterThan(0.33)
  expect(Number(row.dataset.fitGap)).toBeLessThanOrEqual(0.35)
  expect(row.dataset.fit).toBeUndefined()
  // The row is fitted before the body that holds it, so the body is left as it is.
  expect(body.dataset.fitGap).toBeUndefined()
  expect(body.dataset.fit).toBeUndefined()
})

it('LYT-017: a row whose list runs out at the tight gap is made smaller on its own, from its authored size each time', () => {
  const { root, body, row } = rowFixture(125, 60)
  fitSlots(root)
  expect(row.dataset.fitGap).toBe('0.000')
  expect(Number(row.dataset.fit)).toBeLessThanOrEqual(0.808)
  expect(body.dataset.fit).toBeUndefined()
  // Fitting again finds the same, not a smaller size on top of the last one.
  const first = row.dataset.fit
  fitSlots(root)
  expect(row.dataset.fit).toBe(first)
})

it('CLI-008, LYT-017: a row made smaller is said to be, though its text is in its columns', () => {
  const root = document.createElement('div')
  root.innerHTML = `<section class="slide"><div class="box koma" data-tag="main" data-from="0"
    style="font-size: 40px"><div class="koma" data-tag="row" data-from="7" data-fit="0.800"
    style="font-size: 32px">
      <div class="koma" data-tag="col" data-from="20"><p>Caption</p></div>
    </div></div></section>`
  document.body.append(root)
  const row = root.querySelector<HTMLElement>('[data-tag="row"]') as HTMLElement
  const rects = Range.prototype.getClientRects
  Range.prototype.getClientRects = () =>
    [DOMRect.fromRect({ width: 10, height: 10 })] as unknown as DOMRectList
  try {
    expect(fittedTextIn(root)).toEqual([{ element: row, share: 0.8 }])
  } finally {
    Range.prototype.getClientRects = rects
  }
})

it('LYT-017: the item gap pair is read by its own names only, never by the names before', () => {
  // Public release keeps no compatibility for retired forms (2026-11-17): the old names are
  // ordinary custom properties, so the pair set the same under them does not keep the gap.
  const { root, slot } = fixture(
    80,
    60,
    '--koma-list-item-gap: 0.5em; --koma-list-item-gap-min: 0.5em;',
  )
  fitSlots(root)
  expect(Number(slot.dataset.fitGap)).toBeGreaterThan(0.33)
  expect(slot.dataset.fit).toBeUndefined()
})

it('LYT-017: adjacent slide paragraphs tighten --list-gap-share before shrinking text, while article pages keep fixed paragraph gaps', () => {
  const makeParagraphSlot = (documentType?: string) => {
    const root = document.createElement('div')
    const kindAttr = documentType ? ` data-document-type="${documentType}"` : ''
    root.innerHTML = `<section class="slide"${kindAttr}><div class="slot" data-slot="main" style="font-size: 40px; ${GAPS}"><p>Lead</p><p>Follow</p></div></section>`
    document.body.append(root)
    const slot = root.querySelector<HTMLElement>('.slot') as HTMLElement
    Object.defineProperty(slot, 'clientHeight', { value: 60, configurable: true })
    Object.defineProperty(slot, 'scrollHeight', {
      get: () => {
        const size = Number.parseFloat(slot.style.fontSize || '40') / 40
        const gap = Number.parseFloat(slot.style.getPropertyValue('--list-gap-share') || '1')
        return Math.round(size * (50 + 30 * gap))
      },
      configurable: true,
    })
    return { root, slot }
  }

  const slide = makeParagraphSlot()
  fitSlots(slide.root)
  expect(Number(slide.slot.dataset.fitGap)).toBeLessThan(1)
  expect(slide.slot.dataset.fit).toBeUndefined()

  const article = makeParagraphSlot('article')
  fitSlots(article.root)
  expect(article.slot.dataset.fitGap).toBeUndefined()
  expect(article.slot.dataset.fit).toBeDefined()
})

it('LANG-017 LYT-017: display math between a heading and a note closes its block gap before its text is made smaller', () => {
  const MATH =
    '<h3 class="heading heading-1">Energy</h3><div class="math math-display">E</div>' +
    '<div class="math math-display">F</div><p>A note.</p>'
  // Even with list gaps that do not close, the block gap around display blocks does.
  const { root, slot } = fixture(
    80,
    60,
    '--koma-item-gap: 0.5em; --koma-item-gap-min: 0.5em;',
    MATH,
  )
  fitSlots(root)
  expect(Number(slot.dataset.fitGap)).toBeGreaterThan(0.33)
  expect(slot.dataset.fit).toBeUndefined()
  // A theme that sets the block gap's two ends the same keeps it, and the text is made smaller.
  const same = fixture(
    80,
    60,
    '--koma-block-gap: 28px; --koma-block-gap-min: 28px;',
    '<p>One</p><div class="math math-display">E</div>',
  )
  fitSlots(same.root)
  expect(same.slot.dataset.fitGap).toBeUndefined()
  expect(same.slot.dataset.fit).toBeDefined()
})

/**
 * A box on a page of `kind`, `height` px tall, holding a heading, paragraphs, a list and display
 * math; its text is `text` px tall at full size, plus `gaps` px of gap at the wide value.
 */
function kindFixture(kind: string | undefined, height: number, text: number, gaps: number) {
  const root = document.createElement('div')
  const kindAttr = kind ? ` data-document-type="${kind}"` : ''
  root.innerHTML = `<section class="slide"${kindAttr}><div class="box koma" data-tag="main" style="font-size: 40px; ${GAPS}"><h3 class="heading heading-1">Lamps</h3><p>Warm</p><p>Cool</p>${LIST}<div class="math math-display">E</div><p>A note.</p></div></section>`
  document.body.append(root)
  const slot = root.querySelector<HTMLElement>('.koma') as HTMLElement
  const page = root.querySelector<HTMLElement>('.slide') as HTMLElement
  page.getBoundingClientRect = () => DOMRect.fromRect({ x: 0, y: 0, width: 400, height: 4000 })
  slot.getBoundingClientRect = () => DOMRect.fromRect({ x: 10, y: 10, width: 200, height })
  const shares: string[] = []
  Object.defineProperties(slot, {
    clientHeight: { get: () => height },
    scrollHeight: {
      get: () => {
        shares.push(slot.style.getPropertyValue('--list-gap-share'))
        const gap = Number.parseFloat(slot.style.getPropertyValue('--list-gap-share') || '1')
        const size = Number.parseFloat(slot.style.fontSize || '40') / 40
        return Math.round(size * (text + gaps * gap))
      },
    },
  })
  return { root, slot, shares }
}

it.each(['article', 'poster'])(
  'LYT-017 PAGE-004: a %s box that runs out keeps its gaps and only has its text made smaller',
  (kind) => {
    const { root, slot, shares } = kindFixture(kind, 100, 80, 60)
    expect(hasTightenableGaps(slot, getComputedStyle(slot))).toBe(false)
    fitSlots(root)
    expect(slot.dataset.fitGap).toBeUndefined()
    expect(slot.style.getPropertyValue('--list-gap-share')).toBe('')
    expect(shares.every((share) => share === '')).toBe(true)
    // 140 × size fits 100 at about 5/7 of the size, with the gaps at their kind's value.
    expect(Number(slot.dataset.fit)).toBeGreaterThan(0.69)
    expect(Number(slot.dataset.fit)).toBeLessThan(0.73)
    // The room it needs is measured with its gaps as they are.
    expect(atFullTextSize(slot, () => slot.style.getPropertyValue('--list-gap-share'))).toBe('')
  },
)

it.each(['article', 'poster'])(
  'LYT-017 PAGE-004: a taller or shorter %s box that holds its text changes no gap',
  (kind) => {
    for (const height of [141, 400, 2000]) {
      const { root, slot, shares } = kindFixture(kind, height, 80, 60)
      fitSlots(root)
      expect(slot.dataset.fitGap, `${height}`).toBeUndefined()
      expect(slot.dataset.fit, `${height}`).toBeUndefined()
      expect(slot.getAttribute('style')).toBe(`font-size: 40px; ${GAPS}`)
      expect(shares.every((share) => share === '')).toBe(true)
      root.remove()
    }
  },
)

it.each([undefined, 'slide'])(
  'LYT-017: a slide box (kind %s) still closes its gaps up first',
  (kind) => {
    const { root, slot } = kindFixture(kind, 100, 80, 60)
    fitSlots(root)
    expect(Number(slot.dataset.fitGap)).toBeLessThan(1)
    expect(slot.dataset.fit).toBeUndefined()
  },
)
