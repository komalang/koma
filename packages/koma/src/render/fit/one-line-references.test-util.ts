import { vi } from 'vitest'

const rect = (top: number, bottom: number, width = 560) =>
  ({ top, bottom, left: 0, right: width, width, height: bottom - top }) as DOMRect

/** The band's foot and the slot's width, in page pixels of a 1000 px page drawn at 1:1. */
const FOOT = 960
export const WIDTH = 560
const LINE = 26
const GAP = 13

/**
 * A page's two footnotes in its footer band, laid out as a wrapping flex row aligned to the
 * band's foot. At share `s` of their size, their line is `LINE * s` high and they take
 * `natural * s` of the row; past `WIDTH` the second wraps to a row of its own. `cap` is the
 * band's `max-height` left for the slot: taller content runs out of it.
 */
export function references({
  natural,
  kind = 'slide',
  cap = 200,
}: {
  natural: number
  kind?: string
  cap?: number
}) {
  document.body.innerHTML = `<style>.slot { font-size: 20px }</style><section class="slide" data-document-type="${kind}">
    <div class="koma-page-footer"><div class="koma slot" data-slot="references">
      <p class="footnote">1. A cited paper</p>
      <p class="footnote">2. Another cited paper</p>
    </div></div></section>`
  const slide = document.querySelector<HTMLElement>('.slide')
  const band = document.querySelector<HTMLElement>('.koma-page-footer')
  const slot = document.querySelector<HTMLElement>('[data-slot="references"]')
  if (!slide || !band || !slot) throw new Error('Missing fixture')
  const notes = [...slot.querySelectorAll<HTMLElement>('.footnote')]
  const share = () => Number.parseFloat(slot.style.fontSize || '20') / 20
  const oneRow = () => natural * share() <= WIDTH
  const line = () => LINE * share()
  const content = () => (oneRow() ? line() : 2 * line() + GAP * share())
  Object.defineProperty(slide, 'offsetWidth', { value: 1000 })
  slide.getBoundingClientRect = () => rect(0, 1000, 1000)
  band.getBoundingClientRect = () => rect(FOOT - 300, FOOT, 1000)
  Object.defineProperties(slot, {
    clientHeight: { get: () => Math.min(content(), cap) },
    scrollHeight: { get: () => content() },
    clientWidth: { value: WIDTH },
    scrollWidth: { value: WIDTH },
  })
  slot.getBoundingClientRect = () => rect(FOOT - Math.min(content(), cap), FOOT)
  for (const [index, note] of notes.entries()) {
    Object.defineProperty(note, 'clientHeight', { get: line })
    note.getBoundingClientRect = () => {
      // The last footnote sits on the foot; a wrapped first one stands a row above it.
      const bottom = oneRow() || index === 1 ? FOOT : FOOT - line() - GAP * share()
      return rect(bottom - line(), bottom)
    }
  }
  // A footnote's line height follows its size, as `line-height: 1.3` does in a browser.
  const computed = window.getComputedStyle.bind(window)
  vi.spyOn(window, 'getComputedStyle').mockImplementation((element, pseudo) => {
    const style = computed(element, pseudo)
    if (!(element as Element).matches('.footnote')) return style
    return new Proxy(style, {
      get: (target, key) => {
        if (key === 'lineHeight') return `${line()}px`
        const value = Reflect.get(target, key)
        return typeof value === 'function' ? value.bind(target) : value
      },
    })
  })
  return slot
}
