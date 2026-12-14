// @vitest-environment jsdom
import { expect, it } from 'vitest'
import { buildDeck } from '../core/model/deck'
import { renderSlide } from './slide'

/** The first page of `source` drawn, as a document to query. */
function page(source: string): HTMLElement {
  const host = document.createElement('div')
  const first = buildDeck(source, undefined).slides[0]
  if (!first) throw new Error('No page')
  host.innerHTML = renderSlide(first)
  return host
}

it('LANG-023: columns in a flow are as tall as what they hold; rows alone share their parent', () => {
  // Columns, with or without what follows, never fill their frame: what follows comes right below.
  const columns = page('[title: T]\n[main:\n  [col .tint: A]\n  [col .tint: B]\n  After.\n]\n')
  expect(columns.querySelector('.koma-split[data-axis="x"]')?.hasAttribute('data-fill')).toBe(false)
  const alone = page('[title: T]\n[main:\n  [col: A]\n  [col: B]\n]\n')
  expect(alone.querySelector('.koma-split[data-axis="x"]')?.hasAttribute('data-fill')).toBe(false)
  // Rows alone in a frame share its height; rows with something beside them are as tall as theirs.
  const rows = page('[title: T]\n[main:\n  [row: Upper]\n  [row: Lower]\n]\n')
  expect(rows.querySelector('.koma-split[data-axis="y"]')?.hasAttribute('data-fill')).toBe(true)
  const shared = page(
    '[title: T]\n[main:\n  [box .bar: Lead]\n  [row:\n    [col: A]\n    [col: B]\n  ]\n  [box .tint: After]\n]\n',
  )
  expect(shared.querySelector('.koma-split[data-axis="y"]')?.hasAttribute('data-fill')).toBe(false)
})

it('LANG-023: columns in an element whose height the file writes fill that height', () => {
  const host = page('[box #fixed h=400px:\n  [col: A]\n  [col: B]\n]\n')
  expect(host.querySelector('#fixed .koma-split[data-axis="x"]')?.getAttribute('data-fill')).toBe(
    'room',
  )
  // A layout's frame is not a height the file writes: its columns keep their content's height.
  const framed = page('[title: T]\n[main:\n  [col: A]\n  [col: B]\n]\n')
  expect(framed.querySelector('.koma-split[data-axis="x"]')?.hasAttribute('data-fill')).toBe(false)
})

it('LANG-023, LANG-008: an element placed with x or y is out of the flow and marked so', () => {
  // The gap is kept between flow neighbours only; a placed element neither takes nor sets one.
  const host = page('[main:\n  [box #placed x=10% y=20%: Placed]\n  [box #flow: Flow]\n]\n')
  expect(host.querySelector('#placed')?.hasAttribute('data-free')).toBe(true)
  expect(host.querySelector('#flow')?.hasAttribute('data-free')).toBe(false)
})

it('LANG-039: a box alone in a column is not stretched by what the column holds', () => {
  const host = page(
    '[title: T]\n[main:\n  [col:\n    [box #lone .outline: One line]\n  ]\n  [col:\n    [callout #note: C]\n  ]\n  [col:\n    [box #tinted style="background-color: #eef": Tinted]\n  ]\n  [col:\n    [box #written .tint style="height: 100%": Tall]\n  ]\n]\n',
  )
  for (const id of ['lone', 'note', 'tinted', 'written'])
    expect(host.querySelector(`#${id}`)?.hasAttribute('data-stretch'), id).toBe(false)
  // What the author writes is what makes it as tall as the column.
  expect(host.querySelector('#written')?.getAttribute('style')).toContain('height:100%')
})

it('LANG-023: a bare zero gap gives each column its weighted share in valid CSS', () => {
  const shares = (gap: string) =>
    [
      ...page(
        `[title: T]\n[main style="gap: ${gap}":\n  [col: A]\n  [col weight=2: B]\n]\n`,
      ).querySelectorAll<HTMLElement>('[data-tag="col"]'),
    ].map((col) => col.getAttribute('style'))
  const third = 1 / 3
  for (const [gap, length] of <const>[
    ['0', '0px'],
    ['0px', '0px'],
    ['1em', '1em'],
    ['2%', '2%'],
  ])
    expect(shares(gap)).toEqual([
      `flex:0 0 calc((100% - 1 * ${length}) * ${third})`,
      `flex:0 0 calc((100% - 1 * ${length}) * ${2 * third})`,
    ])
  // A browser takes the calc: jsdom's CSS parser keeps a valid flex basis and drops an invalid one.
  const col = page(
    '[title: T]\n[main style="gap: 0":\n  [col: A]\n  [col weight=2: B]\n]\n',
  ).querySelector<HTMLElement>('[data-tag="col"]')
  expect(col?.style.flexBasis).toContain('calc(')
})
