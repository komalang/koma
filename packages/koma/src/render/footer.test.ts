// @vitest-environment jsdom
import { expect, it } from 'vitest'
import { buildKomaDeck } from '../core/model/deck-build'
import { renderSlide } from './slide'

it('LANG-024, LANG-004: the first authored footer owns the generated references without changing source ranges', () => {
  const source =
    '[main: Evidence[^a]]\n[footer #first: Footer text]\n[footer #second x=10% y=75%: Other footer]\n[^a]: Reference text\n'
  const deck = buildKomaDeck(source)
  const slide = deck.slides[0]
  if (!slide) throw Error('Missing slide')
  const footers = slide.content.boxes.filter((box) => box.koma?.role === 'footer')
  expect(footers).toHaveLength(2)
  expect(footers[0]?.layout).toEqual({ x: 96, y: 966.6, w: 1305.6 })
  expect(footers[1]?.layout.y).toBe(810)
  expect(deck.findings.filter((finding) => finding.code === 'duplicate-slot')).toHaveLength(1)
  const host = document.createElement('div')
  host.innerHTML = renderSlide(slide)
  const group = host.querySelector('.koma-footer-group')
  if (!group) throw Error('Missing group')
  expect(group.querySelector('#first')).not.toBeNull()
  expect(group.querySelector('#second')).toBeNull()
  expect(group.querySelectorAll('[data-slot="references"]')).toHaveLength(1)
  expect(group.querySelector('#first')?.textContent).toBe('Footer text')
  expect(group.querySelector('[data-slot="references"]')?.textContent).toContain('Reference text')
  const first = footers[0]
  if (!first) throw Error('Missing footer')
  expect(slide.content.text.slice(first.body.from, first.body.to)).toBe('Footer text')
})

it('LANG-024, LANG-010: optional footer and page number work on each layout, even without footnotes', () => {
  for (const layout of ['cover', 'section', 'content', 'blank']) {
    const source = `===\nlayout: ${layout}\npaginate: true\n===\n[footer #credit: Credit]\n`
    const deck = buildKomaDeck(source)
    const slide = deck.slides[0]
    if (!slide) throw Error('Missing slide')
    expect(deck.findings).toEqual([])
    const host = document.createElement('div')
    host.innerHTML = renderSlide(slide)
    expect(host.querySelector('.koma-footer-group #credit')?.textContent).toBe('Credit')
    expect(host.querySelector('[data-slot="references"]')).toBeNull()
    // The footer and the page number stand in the footer band (THM-024).
    expect(host.querySelector('.koma-page-footer > .koma-footer-group #credit')).not.toBeNull()
    expect(host.querySelector('.koma-page-footer > .page-counter')).not.toBeNull()
  }
})

it('LANG-024: a different box with footer role does not gather the page references', () => {
  const source =
    '[box #other role=footer x=5% y=50%: Other]\n[footer #credit: Credit]\n[^a]: Reference\n'
  const slide = buildKomaDeck(source).slides[0]
  if (!slide) throw Error('Missing slide')
  const host = document.createElement('div')
  host.innerHTML = renderSlide(slide)
  expect(host.querySelector('.koma-footer-group #credit')).not.toBeNull()
  expect(host.querySelector('.koma-footer-group #other')).toBeNull()
})

it('THM-023, THM-024: every page draws its header, body and footer bands; the footer band holds the footer, its notes and the number', () => {
  const source =
    '===\npaginate: true\n===\n[title: T]\n[main: Evidence[^a]]\n[footer #credit: Credit]\n[^a]: Reference text\n'
  const slide = buildKomaDeck(source).slides[0]
  if (!slide) throw Error('Missing slide')
  const host = document.createElement('div')
  host.innerHTML = renderSlide(slide)
  const section = host.querySelector('section') ?? host
  const bands = [...section.children].filter((child) => child.hasAttribute('data-band'))
  expect(bands.map((band) => band.className)).toEqual([
    'koma-page-header',
    'koma-page-body',
    'koma-page-footer with-counter',
  ])
  const [header, body, footer] = bands
  expect(header?.children).toHaveLength(0)
  expect(body?.querySelector(':scope > [data-slot="title"]')).not.toBeNull()
  expect(body?.querySelector('#credit, [data-slot="references"], .page-counter')).toBeNull()
  // The footer, then the notes, in one group; the number beside it.
  expect([...(footer?.children ?? [])].map((child) => child.className)).toEqual([
    'koma-footer-group',
    'page-counter',
  ])
  const group = footer?.firstElementChild
  expect(group?.children[0]?.id).toBe('credit')
  expect(group?.children[1]?.getAttribute('data-slot')).toBe('references')
  // Its left edge is the footer frame's, from the page's left edge.
  expect(group?.getAttribute('style')).toContain(
    'margin-inline-start:calc(96px - var(--page-padding-left))',
  )
})

it('THM-024: a footer the document places stays where it is written; its notes stay in the band', () => {
  const source = '[main: Evidence[^a]]\n[footer #credit y=50%: Credit]\n[^a]: Reference text\n'
  const slide = buildKomaDeck(source).slides[0]
  if (!slide) throw Error('Missing slide')
  const host = document.createElement('div')
  host.innerHTML = renderSlide(slide)
  expect(host.querySelector('.koma-page-body > #credit')?.getAttribute('style')).toContain(
    'top:540px!important',
  )
  const group = host.querySelector('.koma-page-footer > .koma-footer-group.koma-footer-notes')
  expect(group?.querySelector('[data-slot="references"]')?.textContent).toContain('Reference text')
  expect(group?.querySelector('#credit')).toBeNull()
})

it('THM-024: a page with no footer, notes or number has an empty footer band', () => {
  const slide = buildKomaDeck('[title: T]\n').slides[0]
  if (!slide) throw Error('Missing slide')
  const host = document.createElement('div')
  host.innerHTML = renderSlide(slide)
  expect(host.querySelector('.koma-page-footer')?.outerHTML).toBe(
    '<div class="koma-page-footer" data-band="footer"></div>',
  )
})
