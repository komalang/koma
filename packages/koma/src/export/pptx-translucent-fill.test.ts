// @vitest-environment jsdom

import JSZip from 'jszip'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { type BoxLook, boxLookOf } from './look'
import { buildPptx } from './pptx/pptx'
import { assertPptxDecorations } from './pptx/pptx-decoration'
import { PptxLimitError } from './pptx/pptx-limit'

afterEach(() => {
  document.body.replaceChildren()
  vi.restoreAllMocks()
})

/** A box on a page drawn with `css`, as a `.koma` element is. */
function box(css: string) {
  document.body.innerHTML = `<section class="slide"><div class="koma box" style="${css}">Measure</div></section>`
  const section = document.querySelector<HTMLElement>('section')
  const element = document.querySelector<HTMLElement>('.koma')
  if (!section || !element) throw Error('Missing fixture')
  return { section, element }
}

/** The first slide's XML for one frame drawn with `look`, holding text or not. */
async function slideXml(look: BoxLook, text = true) {
  const result = await buildPptx(
    [
      {
        images: [],
        notes: '',
        frames: [
          {
            x: 100,
            y: 200,
            w: 400,
            h: 200,
            r: 0,
            look,
            paragraphs: text
              ? [{ runs: [{ text: 'Measure' }], fontSize: 32, spaceBefore: 0 } as never]
              : [],
            pictures: [],
          },
        ],
      },
    ],
    { width: 1920, height: 1080 },
  )
  const zip = await JSZip.loadAsync(await result.arrayBuffer())
  const xml = await zip.file('ppt/slides/slide1.xml')?.async('string')
  if (!xml) throw Error('Missing slide')
  return xml
}

/**
 * The decoration check on a page whose boxes are laid out, as jsdom does not lay them out. jsdom
 * computes no `text-shadow` as a transparent colour rather than `none`: it is `none` here.
 */
const computed = window.getComputedStyle.bind(window)
function decorations(section: HTMLElement) {
  vi.spyOn(window, 'getComputedStyle').mockImplementation((element, pseudo) => {
    const style = computed(element, pseudo)
    return new Proxy(style, {
      get: (target, key) =>
        key === 'getPropertyValue'
          ? (name: string) => (name === 'text-shadow' ? 'none' : target.getPropertyValue(name))
          : Reflect.get(target, key, target),
    })
  })
  Object.assign(section, { getAnimations: () => [] })
  for (const element of [section, ...section.querySelectorAll('*')])
    Object.assign(element, { getClientRects: () => [{ width: 10, height: 10 }] })
  return assertPptxDecorations(section, 2)
}

describe('EXP-002: a see-through fill reaches PowerPoint with its alpha', () => {
  it.each([
    ['.shape.tint', 'rgba(45, 40, 127, 0.14)', 0.14, '14000'],
    ['.shape.bar', 'rgba(45, 40, 127, 0.08)', 0.08, '8000'],
  ])('%s keeps its accent colour and writes its alpha', async (_, css, alpha, value) => {
    const { section, element } = box(`background-color: ${css}`)
    expect(() => decorations(section)).not.toThrow()
    const look = boxLookOf(element)
    expect(look).toMatchObject({ fill: '2D287F', fillAlpha: alpha })
    const solid = `<a:solidFill><a:srgbClr val="2D287F"><a:alpha val="${value}"/></a:srgbClr></a:solidFill>`
    // A box with text draws its fill on its text box; one without draws a shape of its own.
    expect(await slideXml(look)).toContain(solid)
    expect(await slideXml(look, false)).toContain(solid)
  })

  it('an opaque fill writes no alpha', async () => {
    const look = boxLookOf(box('background-color: rgb(45, 40, 127)').element)
    expect(look.fill).toBe('2D287F')
    expect(look.fillAlpha).toBeUndefined()
    const xml = await slideXml(look)
    expect(xml).toContain('<a:solidFill><a:srgbClr val="2D287F"/></a:solidFill>')
    expect(xml).not.toContain('<a:alpha')
  })

  it('a clear fill draws no fill', async () => {
    const look = boxLookOf(box('background-color: rgba(0, 0, 0, 0)').element)
    expect(look.fill).toBeUndefined()
    expect(look.fillAlpha).toBeUndefined()
    expect(await slideXml(look)).toContain('<a:noFill/><a:ln></a:ln></p:spPr>')
  })

  it('a shadow behind a see-through fill is still refused, as PowerPoint draws it through the fill', () => {
    const shadow = 'box-shadow: rgba(15, 23, 42, 0.14) 0px 4px 16px 0px'
    const { section, element } = box(`background-color: rgba(45, 40, 127, 0.14); ${shadow}`)
    expect(boxLookOf(element).shadow).toBeUndefined()
    let refused: unknown
    try {
      decorations(section)
    } catch (error) {
      refused = error
    }
    expect(refused).toBeInstanceOf(PptxLimitError)
    expect(refused).toMatchObject({ page: 2, what: 'box-shadow on div' })
    // An opaque card's shadow is one PowerPoint draws.
    const card = box(`background-color: rgb(255, 255, 255); ${shadow}`)
    expect(decorations(card.section)).toEqual([card.element])
  })
})
