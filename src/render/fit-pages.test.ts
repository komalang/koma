// @vitest-environment jsdom
import { afterEach, expect, it } from 'vitest'
import { fitSlots } from './fit'

afterEach(() => document.body.replaceChildren())

/** A Japanese page with a narrow and a wide slot, and a column centred by its style. */
function page(id: string) {
  const section = document.createElement('section')
  section.className = 'slide'
  section.lang = 'ja'
  section.id = id
  section.innerHTML = `
    <div class="slot" data-width="60" style="font-size: 10px">短い</div>
    <div class="slot" data-width="400" style="font-size: 10px">長い文章</div>
    <div class="koma" data-tag="col" style="align-content: center"></div>`
  for (const slot of section.querySelectorAll<HTMLElement>('[data-width]'))
    Object.defineProperty(slot, 'clientWidth', { value: Number(slot.dataset.width) })
  document.body.append(section)
  return section
}

const marks = (section: HTMLElement) =>
  [...section.querySelectorAll<HTMLElement>('.slot, .koma')].map((block) => [
    block.hasAttribute('data-short-lines'),
    block.dataset.align,
  ])

it('SRC-004, THM-001, LANG-023: pages fitted together are fitted as each is on its own', () => {
  const alone = page('alone')
  fitSlots(alone)
  const one = page('one')
  const two = page('two')
  fitSlots([one, two])
  expect(marks(alone)).toEqual([
    [true, undefined],
    [false, undefined],
    [false, 'center'],
  ])
  expect(marks(one)).toEqual(marks(alone))
  expect(marks(two)).toEqual(marks(alone))
  // Fitting no pages does nothing.
  expect(() => fitSlots([])).not.toThrow()
})
