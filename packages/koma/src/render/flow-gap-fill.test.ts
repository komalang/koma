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

it('LANG-033: a gap on an element with no split is the gap of its own flow, its padding no least', () => {
  const host = page(
    '[title: T]\n[main:\n  [box #card style="padding: 40px; gap: 8px 30px":\n    [box: Tag]\n    Text\n  ]\n  [box #plain: Plain]\n]\n',
  )
  const card = host.querySelector<HTMLElement>('#card')
  // The first of two values, as the gap between what its flow holds one under the next.
  expect(card?.hasAttribute('data-flow-gap')).toBe(true)
  expect(card?.style.getPropertyValue('--koma-own-gap')).toBe('8px')
  expect(card?.style.getPropertyValue('gap')).toBe('')
  expect(host.querySelector('#plain')?.hasAttribute('data-flow-gap')).toBe(false)
  // A placed box writes it the same way.
  const placed = page('[title: T]\n[box #p x=10% y=20% w=30% style="gap: 0": [box: A]\n  B\n]\n')
  expect(placed.querySelector<HTMLElement>('#p')?.style.getPropertyValue('--koma-own-gap')).toBe(
    '0px',
  )
})

it('LANG-033, LANG-023: an element holding a split gives its gap to the split, not its flow', () => {
  const host = page(
    '[title: T]\n[main:\n  [box #holder style="gap: 48px":\n    [col: A]\n    [col: B]\n  ]\n]\n',
  )
  const holder = host.querySelector<HTMLElement>('#holder')
  expect(holder?.hasAttribute('data-flow-gap')).toBe(false)
  expect(holder?.querySelector<HTMLElement>('.koma-split')?.style.getPropertyValue('gap')).toBe(
    '48px',
  )
})

it('LANG-033: columns fill a row that shares its split’s height, and the page’s own flow when alone', () => {
  const rows = page(
    '[title: T]\n[main:\n  [row:\n    [col: A]\n    [col: B]\n  ]\n  [row:\n    Lead\n    [col: C]\n    [col: D]\n  ]\n]\n',
  )
  const [first, second] = rows.querySelectorAll('.koma-split[data-axis="x"]')
  expect(first?.getAttribute('data-fill')).toBe('room')
  // With something above them, they fill what is left.
  expect(second?.getAttribute('data-fill')).toBe('room')
  const flow = page('[col: A]\n[col: B]\n')
  expect(flow.querySelector('.koma-split[data-axis="x"]')?.getAttribute('data-fill')).toBe('room')
  // Beside something else in the page's own flow, they keep what they hold.
  const shared = page('Lead text\n\n[col: A]\n[col: B]\n')
  expect(shared.querySelector('.koma-split[data-axis="x"]')?.hasAttribute('data-fill')).toBe(false)
  // Rows that do not share a height leave their columns as tall as what they hold.
  const loose = page(
    '[title: T]\n[main:\n  [box .bar: Lead]\n  [row:\n    [col: A]\n    [col: B]\n  ]\n  [box: After]\n]\n',
  )
  expect(loose.querySelector('.koma-split[data-axis="x"]')?.hasAttribute('data-fill')).toBe(false)
})

it('LANG-039: columns with a picture alone in one fill a shared row as any columns do', () => {
  const rows = page(
    '[title: T]\n[main:\n  [row: Lead]\n  [row:\n    [col:\n      [figure src=a.svg alt="A":\n        A\n      ]\n    ]\n    [col: B]\n  ]\n]\n',
  )
  const split = rows.querySelector('.koma-split[data-axis="x"]')
  expect(split?.hasAttribute('data-fill')).toBe(true)
  expect(split?.hasAttribute('data-gives')).toBe(false)
})

it('LANG-039: a lone box with a surface is not stretched in a filled row or the page’s flow', () => {
  const rows = page(
    '[title: T]\n[main:\n  [row:\n    [col:\n      [box #a .outline: A]\n    ]\n    [col: B]\n  ]\n  [row: Lower]\n]\n',
  )
  expect(rows.querySelector('#a')?.hasAttribute('data-stretch')).toBe(false)
  const flow = page('[col:\n  [box #b style="border-top: 2px solid #333": B]\n]\n[col: C]\n')
  expect(flow.querySelector('#b')?.hasAttribute('data-stretch')).toBe(false)
})

it('LANG-033: columns alone in the page’s flow fill it, with footnotes gathered apart', () => {
  const host = page('[col: A[^1]]\n[col: B]\n\n[^1]: An invented note.\n')
  expect(
    host.querySelector('.koma-page-flow .koma-split[data-axis="x"]')?.getAttribute('data-fill'),
  ).toBe('room')
  expect(host.querySelector('[data-slot="references"]')).not.toBeNull()
})

it('LANG-033: a two-value gap with a function is no flow gap: the theme’s holds (known limit)', () => {
  const host = page(
    '[title: T]\n[main:\n  [box #f style="gap: calc(4px + 4px) 20px":\n    [box: A]\n    B\n  ]\n]\n',
  )
  const box = host.querySelector<HTMLElement>('#f')
  expect(box?.hasAttribute('data-flow-gap')).toBe(false)
  expect(box?.style.getPropertyValue('--koma-own-gap')).toBe('')
  // One function alone is a gap as written.
  const one = page(
    '[title: T]\n[main:\n  [box #g style="gap: calc(4px + 4px)":\n    [box: A]\n    B\n  ]\n]\n',
  )
  expect(one.querySelector<HTMLElement>('#g')?.style.getPropertyValue('--koma-own-gap')).toBe(
    'calc(4px + 4px)',
  )
})

it('LANG-033: plain elements in a gap flow take their edge blocks’ space away, through plain ones only', () => {
  const host = page(
    '[title: T]\n[main:\n  [box #holder style="gap: 10px":\n    [box #a:\n      [box #a1: Inner]\n      [box #a2 style="padding: 12px": Padded]\n    ]\n    [box #b style="padding: 20px": Own]\n    [box #c .outline: Surface]\n  ]\n]\n',
  )
  const trim = (id: string) => host.querySelector(`#${id}`)?.getAttribute('data-trim') ?? null
  expect(trim('a')).toBe('top bottom')
  // The first element of a plain one takes its space above away; the last, padded, keeps its inside.
  expect(trim('a1')).toBe('top')
  expect(trim('a2')).toBeNull()
  expect(trim('b')).toBeNull()
  expect(trim('c')).toBeNull()
  // Nothing is marked outside a gap flow.
  const plain = page('[title: T]\n[main:\n  [box #p:\n    [box #q: Q]\n  ]\n]\n')
  expect(plain.querySelector('[data-trim]')).toBeNull()
})

it('LANG-033: only padding or a line above or below, a surface or `tag` keeps an element’s inside', () => {
  const host = page(
    '[title: T]\n[main:\n  [box #holder style="gap: 10px":\n    [box #side style="padding-left: 12px": Side]\n    [box #round style="border-radius: 8px": Round]\n    [box #zero style="padding: 0": Zero]\n    [box #left style="border-left: 2px solid #333": Left]\n    [box #pad style="padding: 4px 0": Pad]\n    [box #line style="border-bottom: 1px solid #333": Line]\n    [box #none style="border: none": None]\n    [box #tag .tag: Tag]\n  ]\n]\n',
  )
  const trimmed = (id: string) => host.querySelector(`#${id}`)?.hasAttribute('data-trim')
  for (const id of ['side', 'round', 'zero', 'none']) expect(trimmed(id), id).toBe(true)
  for (const id of ['left', 'pad', 'line', 'tag']) expect(trimmed(id), id).toBe(false)
})
