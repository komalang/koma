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

const fig = (id: string, more = '') => `[figure #${id} ${more}src=a.svg alt=A: Caption]`

it('LANG-004: a figure with no size takes what is left of a parent with a height of its own', () => {
  // Rows alone on the page share its height, so each row has a height of its own (LANG-023).
  const host = page(
    `[row:\n  - Above\n  ${fig('one')}\n  ${fig('two')}\n]\n[row:\n  [box h=50%:\n    ${fig('held')}\n  ]\n]\n`,
  )
  for (const id of ['one', 'two', 'held']) {
    const figure = host.querySelector<HTMLElement>(`#${id}`)
    expect(figure?.dataset.figureFit).toBe('contain')
    expect(figure?.hasAttribute('data-figure-rest')).toBe(true)
    // What holds it lays out what it holds one under the next, sharing what is left.
    expect(figure?.parentElement?.classList.contains('koma-splits')).toBe(true)
  }
})

it('LANG-039: a figure alone in a column keeps the height it writes, as anywhere', () => {
  const host = page(
    `[title: T]\n[main:\n  [col:\n    ${fig('tall', 'h=100% ')}\n  ]\n  [col:\n    - Text\n  ]\n]\n`,
  )
  const tall = host.querySelector<HTMLElement>('#tall')
  expect(tall?.hasAttribute('data-figure-lone')).toBe(false)
  expect(tall?.getAttribute('style') ?? '').toContain('height')
})

it('LANG-039: a figure alone in a column is drawn as one beside text is', () => {
  // A column is as tall as its row's tallest content, so it has no height for a figure to share.
  const host = page(
    `[title: T]\n[main:\n  [col:\n    ${fig('alone')}\n  ]\n  [col:\n    - Text\n    ${fig('beside')}\n  ]\n]\n`,
  )
  for (const id of ['alone', 'beside']) {
    const figure = host.querySelector<HTMLElement>(`#${id}`)
    expect(figure?.dataset.figureFit, id).toBeUndefined()
    expect(figure?.hasAttribute('data-figure-lone'), id).toBe(false)
  }
})

it('LANG-004: on the page itself and in a layout frame, a figure with no size fills its place', () => {
  const flow = page(`[title: T]\n${fig('flow')}\n`).querySelector<HTMLElement>('#flow')
  expect(flow?.dataset.figureFit).toBe('contain')
  expect(flow?.closest('[data-page-flow]')?.classList.contains('koma-splits')).toBe(true)
  const frame = page(
    `---\nlayout: content\n---\n\n[title: T]\n[main:\n  [figure #framed src=a.svg alt=A: Caption]\n]\n`,
  ).querySelector<HTMLElement>('#framed')
  expect(frame?.dataset.figureFit).toBe('contain')
})

it('LANG-004: a figure with w or h, placed by x and y, or in a koma that grows keeps its size', () => {
  const host = page(
    `[row:\n  [col:\n    ${fig('wide', 'w=50% ')}\n  ]\n  [col:\n    ${fig('tall', 'h=300px ')}\n  ]\n  [col:\n    [box:\n      ${fig('grown')}\n    ]\n    [box h=40%:\n      [box:\n        ${fig('deeper')}\n      ]\n    ]\n  ]\n]\n\n[figure #free x=10% y=10% src=a.svg alt=A: Caption]\n`,
  )
  const at = (id: string) => host.querySelector<HTMLElement>(`#${id}`)
  expect(at('wide')?.dataset.figureFit).toBe('width')
  expect(at('tall')?.dataset.figureFit).toBe('contain')
  for (const id of ['wide', 'tall', 'grown', 'deeper', 'free'])
    expect(at(id)?.hasAttribute('data-figure-rest')).toBe(false)
  for (const id of ['grown', 'deeper', 'free']) expect(at(id)?.dataset.figureFit).toBeUndefined()
  // A koma that grows with what it holds is not made a stack for a figure it cannot share with.
  expect(at('grown')?.parentElement?.classList.contains('koma-splits')).toBe(false)
})
