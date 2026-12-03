// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest'
import { buildDeck } from '../core/model/deck'
import { placeShapeText } from './shape-text'
import { renderSlide } from './slide'

const html = (text: string) => {
  const slide = buildDeck(`+++\n\n${text}\n`).slides[0]
  if (!slide) throw new Error('no page')
  return renderSlide(slide)
}

/** Lays out every shape under `root` at a size jsdom cannot measure, with a 2 px line. */
function laidOut(markup: string, sizes: Record<string, [number, number]>) {
  const root = document.createElement('div')
  root.innerHTML = markup
  document.body.append(root)
  for (const [id, [width, height]] of Object.entries(sizes)) {
    const element = root.querySelector<HTMLElement>(`#${id}`)
    if (!element) throw new Error(`no ${id}`)
    element.style.borderWidth = '2px'
    element.style.borderStyle = 'solid'
    Object.defineProperty(element, 'offsetWidth', { get: () => width, configurable: true })
    Object.defineProperty(element, 'offsetHeight', { get: () => height, configurable: true })
    // An ellipse grown to its text measures its text rectangle as its client height.
    Object.defineProperty(element, 'clientHeight', { get: () => 40, configurable: true })
  }
  return root
}

const px = (value: string) => Number.parseFloat(value)

afterEach(() => {
  document.body.replaceChildren()
})

describe('LANG-041: a shape draws its outline and puts its text in the rectangle inside it', () => {
  it('marks the shape with its kind, and its corners come from radius alone', () => {
    const rect = html(
      '[shape#a type=rect x=0 y=0 w=320px h=180px radius=16px style="border-radius: 4px": A]',
    )
    expect(rect).toMatch(/class="[^"]*\bshape shape-rect\b/)
    expect(rect).toContain('data-tag="shape"')
    expect(rect).toContain('border-radius:16px!important')
    expect(rect).not.toContain('border-radius: 4px')
    const ellipse = html('[shape#b type=ellipse x=0 y=0 w=240px h=240px: B]')
    expect(ellipse).toMatch(/class="[^"]*\bshape shape-ellipse\b/)
    expect(ellipse).toContain('border-radius:50%!important')
    // A box is no shape, whatever its classes.
    expect(html('[box.outline#d x=0 y=0 w=240px h=240px: D]')).not.toContain('shape-')
  })

  it('insets a rounded rectangle’s text by r × (1 − 1/√2), a radius in % of its shorter side', () => {
    const root = laidOut(
      html(
        '[shape#a type=rect x=0 y=0 w=320px h=180px radius=20px: A]\n[shape#b type=rect x=0 y=200px w=320px h=180px radius=50%: B]',
      ),
      { a: [320, 180], b: [320, 180] },
    )
    placeShapeText([root])
    const a = root.querySelector<HTMLElement>('#a') as HTMLElement
    const inset = 20 * (1 - Math.SQRT1_2)
    expect(px(a.style.paddingTop)).toBeCloseTo(inset, 1)
    expect(px(a.style.paddingLeft)).toBeCloseTo(inset, 1)
    expect(a.dataset.shapeInset).toBe(
      `${Math.round(inset * 100) / 100} ${Math.round(inset * 100) / 100}`,
    )
    const b = root.querySelector<HTMLElement>('#b') as HTMLElement
    // 50% of the shorter side, 180 px, is a radius of 90 px: the ends are half circles.
    expect(b.style.borderRadius).toBe('90px')
    expect(px(b.style.paddingTop)).toBeCloseTo(90 * (1 - Math.SQRT1_2), 1)
  })

  it('puts an ellipse’s text in the rectangle inscribed in it, √2 times as tall when it grows', () => {
    const root = laidOut(
      html(
        '[shape#a type=ellipse x=0 y=0 w=240px h=120px: A]\n[shape#b type=ellipse x=0 y=200px w=240px: B]',
      ),
      { a: [240, 120], b: [240, 60] },
    )
    placeShapeText([root])
    const a = root.querySelector<HTMLElement>('#a') as HTMLElement
    const share = (1 - Math.SQRT1_2) / 2
    expect(px(a.style.paddingLeft)).toBeCloseTo(236 * share, 1)
    expect(px(a.style.paddingTop)).toBeCloseTo(116 * share, 1)
    const b = root.querySelector<HTMLElement>('#b') as HTMLElement
    expect(b.dataset.shapeFit).toBe('')
    // Its text rectangle is 40 px tall, so the ellipse inside its line is 40√2 tall.
    expect(px(b.style.paddingTop)).toBeCloseTo((40 * (Math.SQRT2 - 1)) / 2, 1)
  })

  it('measures again from what is written, never from its last placing', () => {
    const root = laidOut(html('[shape#a type=rect x=0 y=0 w=320px h=180px radius=20px: A]'), {
      a: [320, 180],
    })
    placeShapeText([root])
    placeShapeText([root])
    const a = root.querySelector<HTMLElement>('#a') as HTMLElement
    expect(px(a.style.paddingTop)).toBeCloseTo(20 * (1 - Math.SQRT1_2), 1)
  })
})

describe('LANG-041: a rectangle grown to its text takes its radius from the height it ends with', () => {
  it('makes 50% a pill whose ends are half circles of the final height', () => {
    const root = laidOut(html('[shape#p type=rect x=0 y=0 w=400px radius=50%: A]'), {
      p: [400, 60],
    })
    placeShapeText([root])
    const p = root.querySelector<HTMLElement>('#p') as HTMLElement
    const inset = 1 - Math.SQRT1_2
    const radius = px(p.style.borderRadius)
    const final = 60 + 2 * radius * inset
    expect(radius).toBeCloseTo(final / 2, 1)
    expect(px(p.style.paddingTop)).toBeCloseTo(radius * inset, 1)
  })
})
