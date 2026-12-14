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

/** The paragraph drawn around the picture whose alt text is `alt`. */
const paragraph = (host: HTMLElement, alt: string) =>
  host.querySelector<HTMLImageElement>(`img[alt="${alt}"]`)?.parentElement ?? null

it('LANG-004: a paragraph of pictures alone in a parent with a height takes what is left, as a figure does', () => {
  // Rows alone on the page share its height, so each row has a height of its own (LANG-023).
  const host = page(
    '[row:\n  ![Tall](a.png)\n]\n[row:\n  - A point\n  ![One](a.png)\n\n  ![Two](a.png)\n]\n',
  )
  for (const alt of ['Tall', 'One', 'Two']) {
    const p = paragraph(host, alt)
    expect(p?.tagName).toBe('P')
    expect(p?.hasAttribute('data-picture-rest')).toBe(true)
    // What holds it lays out what it holds one under the next, sharing what is left.
    expect(p?.parentElement?.classList.contains('koma-splits')).toBe(true)
  }
})

it('LANG-004: pictures on consecutive lines share what is left, one under the next', () => {
  const host = page('[row:\n  ![Upper](a.png)\n  ![Lower](b.png)\n]\n')
  const upper = paragraph(host, 'Upper')
  const lower = paragraph(host, 'Lower')
  expect(upper).not.toBe(lower)
  for (const p of [upper, lower]) {
    expect(p?.hasAttribute('data-picture-rest')).toBe(true)
    expect(p?.parentElement).toBe(upper?.parentElement)
  }
})

it('LANG-039: pictures alone in a column keep their size, as pictures beside text do', () => {
  const host = page(
    '[title: T]\n[main:\n  [col weight=5:\n    ![Alone](a.png)\n  ]\n  [col weight=4:\n    - A point\n    ![Beside](a.png)\n  ]\n]\n',
  )
  for (const name of ['Alone', 'Beside']) {
    const picture = paragraph(host, name)
    expect(picture?.hasAttribute('data-picture-lone'), name).toBe(false)
    expect(picture?.hasAttribute('data-picture-rest'), name).toBe(false)
  }
})

it('LANG-004: in a layout frame and alone on the page, a paragraph of pictures fills its place', () => {
  const framed = page('[title: T]\n[main:\n  ![Framed](a.png)\n]\n')
  expect(paragraph(framed, 'Framed')?.hasAttribute('data-picture-rest')).toBe(true)
  // Bare pictures on the page are a run of bare text that is only pictures: it fills the flow.
  const flow = page('[title: T]\n\n![Bare](a.png)\n')
  const bare = paragraph(flow, 'Bare')
  expect(bare?.hasAttribute('data-picture-rest')).toBe(true)
  const run = bare?.closest<HTMLElement>('.koma')
  expect(run?.hasAttribute('data-figure-rest')).toBe(true)
  expect(run?.closest('[data-page-flow]')?.classList.contains('koma-splits')).toBe(true)
})

it('LANG-004: pictures placed by x and y, in a growing box, in a caption or among text keep their size', () => {
  const host = page(
    '[row:\n  [col:\n    [box:\n      ![Grown](a.png)\n    ]\n    [figure #fig src=a.svg alt=A:\n      ![Caption](a.png)\n    ]\n  ]\n]\n\n[box x=10% y=10% w=30% h=30%:\n  ![Free](a.png)\n]\n',
  )
  for (const alt of ['Grown', 'Caption', 'Free'])
    expect(paragraph(host, alt)?.hasAttribute('data-picture-rest')).toBe(false)
  // A picture placed by x and y is drawn at its box's width, as before.
  expect(paragraph(host, 'Free')?.parentElement?.classList.contains('koma-image')).toBe(true)
  // A koma that grows with what it holds is not made a stack for a picture it cannot share with.
  expect(paragraph(host, 'Grown')?.parentElement?.classList.contains('koma-splits')).toBe(false)
  // Text and pictures together stay one bare run on the page, at the picture's size.
  const mixed = page('[title: T]\n\nA sentence.\n\n![Mixed](a.png)\n')
  expect(paragraph(mixed, 'Mixed')?.hasAttribute('data-picture-rest')).toBe(false)
})
