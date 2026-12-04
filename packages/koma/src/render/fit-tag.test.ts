// @vitest-environment jsdom
import { expect, it } from 'vitest'
import { buildKomaDeck } from '../core/model/deck-build'
import { fitSlots } from './fit'
import { renderSlide } from './slide'

it('LYT-017: authored title typography changes from 96 to 240 to 96 refit and restore full size', () => {
  const host = document.createElement('div')
  document.body.append(host)
  try {
    for (const size of [96, 240, 96]) {
      const source = `===\ntheme: default\n===\n[title y=10% h=14% style="font-size:${size}px;line-height:1.2": A title that fits on one line]\n[main y=30%:\n  - First point\n  - Second point\n]\n`
      const page = buildKomaDeck(source).slides[0]
      if (!page) throw new Error('Expected the authored title page')
      // Each redraw, as in loadDeck, uses the new authored style rather than a stale fit.
      host.innerHTML = renderSlide(page)
      const title = host.querySelector<HTMLElement>('[data-slot="title"]')
      const body = host.querySelector<HTMLElement>('[data-slot="main"]')
      if (!title || !body) throw new Error('Expected the title and body owners')
      // Deterministic layout input; actual wrapping remains in the canvas/presentation E2E.
      Object.defineProperties(title, {
        clientHeight: { value: 151 },
        scrollHeight: { value: size === 240 ? 302 : 151 },
      })
      const beforeBody = body.outerHTML
      fitSlots(host)
      if (size === 240) expect(title.dataset.fit).toMatch(/^0\.\d+$/)
      else {
        expect(title.dataset.fit).toBeUndefined()
        expect(getComputedStyle(title).fontSize).toBe('96px')
      }
      expect([...body.querySelectorAll('li')].map((item) => item.textContent)).toEqual([
        'First point',
        'Second point',
      ])
      expect(body.outerHTML).toBe(beforeBody)
    }
  } finally {
    host.remove()
  }
})

it('LYT-017: empty and zero-size title content keeps full size and clears stale fitting', () => {
  const host = document.createElement('div')
  host.innerHTML = `<style>.fit-empty-fixture .koma { font-size: 40px }</style>
    <div class="slide fit-empty-fixture">
      <div class="box koma" data-tag="title"></div>
      <div class="box koma" data-tag="title"><h2></h2></div>
      <div class="box koma" data-tag="title"><h2>Long title content</h2></div>
    </div>`
  document.body.append(host)
  try {
    const titles = [...host.querySelectorAll<HTMLElement>('.koma')]
    let overflowing = true
    for (const [i, title] of titles.entries()) {
      Object.defineProperty(title, 'clientHeight', { value: 100 })
      Object.defineProperty(title, 'scrollHeight', {
        get: () => (i === 2 && overflowing ? 200 : 0),
      })
    }
    fitSlots(host)
    expect(titles[0]?.dataset.fit).toBeUndefined()
    expect(titles[1]?.dataset.fit).toBeUndefined()
    expect(titles[2]?.dataset.fit).toBeDefined()
    const formerlyLong = titles[2]?.querySelector('h2')
    if (!formerlyLong) throw new Error('Expected the previously overflowing title')
    formerlyLong.textContent = ''
    overflowing = false
    fitSlots(host)
    for (const title of titles) {
      expect(title.dataset.fit).toBeUndefined()
      expect(title.style.fontSize).toBe('')
      expect(getComputedStyle(title).fontSize).toBe('40px')
    }
  } finally {
    host.remove()
  }
})

it('keeps an overflowing subtitle at its authored size when tag and slot differ', () => {
  const host = document.createElement('div')
  host.innerHTML = `<div class="slide">
    <div class="box koma" data-tag="subtitle" data-slot="left" style="font-size: 40px">Subtitle</div>
    <div class="box koma" data-tag="title" data-slot="right" style="font-size: 40px">Title</div>
  </div>`
  document.body.append(host)
  const [subtitle, title] = host.querySelectorAll<HTMLElement>('.koma')
  for (const element of [subtitle, title]) {
    if (!element) throw new Error('Missing fixture')
    Object.defineProperty(element, 'clientHeight', { value: 100 })
    Object.defineProperty(element, 'scrollHeight', { value: 200 })
  }
  fitSlots(host)
  expect(subtitle?.dataset.fit).toBeUndefined()
  expect(title?.dataset.fit).toBeDefined()
  host.remove()
})

it('LYT-017: keeps an overflowing label at its authored size, by tag or by slot role', () => {
  const host = document.createElement('div')
  host.innerHTML = `<div class="slide">
    <div class="box koma" data-tag="label" data-slot="left" style="font-size: 40px">Label</div>
    <div class="slot" data-role="label" style="font-size: 40px">Label</div>
    <div class="box koma" data-tag="title" data-slot="right" style="font-size: 40px">Title</div>
  </div>`
  document.body.append(host)
  const [byTag, byRole, title] = host.querySelectorAll<HTMLElement>('.koma, .slot')
  for (const element of [byTag, byRole, title]) {
    if (!element) throw new Error('Missing fixture')
    Object.defineProperty(element, 'clientHeight', { value: 100 })
    Object.defineProperty(element, 'scrollHeight', { value: 200 })
  }
  fitSlots(host)
  expect(byTag?.dataset.fit).toBeUndefined()
  expect(byRole?.dataset.fit).toBeUndefined()
  expect(byRole?.style.fontSize).toBe('40px')
  expect(title?.dataset.fit).toBeDefined()
  host.remove()
})
