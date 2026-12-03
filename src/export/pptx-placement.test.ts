// @vitest-environment jsdom
import JSZip from 'jszip'
import { afterEach, describe, expect, it } from 'vitest'
import { boxLookOf } from './look'
import { captioned, type Frame } from './measure'
import type { Paragraph } from './paragraphs'
import { buildPptx } from './pptx/pptx'

const PAGE = { width: 1920, height: 1080 }
/** EMU to the logical pixel. */
const EMU = 9525

const paragraph = (text: string, spaceBefore: number): Paragraph => ({
  runs: [{ text }],
  fontSize: 24,
  spaceBefore,
  level: 0,
})

async function slideXml(frames: Frame[]) {
  const blob = await buildPptx([{ images: [], notes: '', frames }], PAGE)
  const zip = await JSZip.loadAsync(await blob.arrayBuffer())
  return (await zip.file('ppt/slides/slide1.xml')?.async('string')) ?? ''
}

/** Each shape of a slide: its place in logical pixels, its anchor, its geometry and its text. */
function shapes(xml: string) {
  return [...xml.matchAll(/<p:sp>.*?<\/p:sp>/gs)].map(([shape]) => {
    const [, x, y, w, h] =
      /<a:off x="(\d+)" y="(\d+)"\/><a:ext cx="(\d+)" cy="(\d+)"\/>/.exec(shape) ?? []
    return {
      place: [x, y, w, h].map((value) => Math.round(Number(value) / EMU)),
      anchor: /anchor="(\w+)"/.exec(shape)?.[1],
      geometry: /prst="(\w+)"/.exec(shape)?.[1],
      filled: shape.includes('<a:solidFill><a:srgbClr val="ABCDEF"'),
      text: [...shape.matchAll(/<a:t>([^<]*)<\/a:t>/g)].map((match) => match[1]).join(''),
      // The space above its first paragraph, in hundredths of a point; none when there is none.
      spaceBefore: /<a:spcBef><a:spcPts val="(\d+)"/.exec(
        /<a:p>.*?<\/a:p>/s.exec(shape)?.[0] ?? '',
      )?.[1],
      // The text box's top inset, in logical pixels.
      top: Math.round(Number(/tIns="(\d+)"/.exec(shape)?.[1] ?? 0) / EMU),
    }
  })
}

afterEach(() => {
  document.body.replaceChildren()
})

describe('LANG-004, EXP-002: a figure caption goes to PowerPoint under its picture', () => {
  const figure = () => {
    const element = document.createElement('div')
    element.dataset.tag = 'figure'
    return element
  }
  const frame = (more: Partial<Frame> = {}): Frame => ({
    x: 200,
    y: 300,
    w: 800,
    h: 540,
    r: 0,
    paragraphs: [paragraph('Caption', 444), paragraph('Second line', 4)],
    pictures: [],
    ...more,
  })

  it('starts the caption text box where the caption is drawn, with no space above it', () => {
    const held = captioned(figure(), frame())
    expect(held.textTop).toBe(444)
    expect(held.paragraphs.map((p) => p.spaceBefore)).toEqual([0, 4])
    expect({ x: held.x, y: held.y, w: held.w, h: held.h }).toEqual({
      x: 200,
      y: 300,
      w: 800,
      h: 540,
    })
  })

  it('leaves frames that are not figures, and turned figures, as measured', () => {
    const box = document.createElement('div')
    box.dataset.tag = 'box'
    expect(captioned(box, frame()).textTop).toBeUndefined()
    expect(captioned(figure(), frame({ r: 12 })).textTop).toBeUndefined()
  })

  it('writes the text box below the picture, and a figure’s own shape over its whole frame', async () => {
    const xml = await slideXml([
      captioned(figure(), frame({ look: { fill: 'ABCDEF', line: { color: '123456', width: 2 } } })),
    ])
    const [shape, text] = shapes(xml)
    expect(shape).toMatchObject({ place: [200, 300, 800, 540], filled: true, text: '' })
    expect(text).toMatchObject({ place: [200, 744, 800, 96], filled: false, anchor: 't' })
    expect(text?.text).toBe('CaptionSecond line')
    // No space above the caption is left for a reader of the file to keep or drop.
    expect(text?.spaceBefore).toBeUndefined()
  })
})

describe('FP-004, INS-006, EXP-002: a free box whose text is centred or ended keeps it so in PowerPoint', () => {
  const box = (style: string, html = 'Centred text') => {
    const element = document.createElement('div')
    element.className = 'box koma'
    element.dataset.tag = 'box'
    element.setAttribute('style', style)
    element.innerHTML = `<p>${html}</p>`
    document.body.append(element)
    return element
  }

  it('reads the box’s align-content as where its text is held', () => {
    expect(boxLookOf(box('align-content: safe center; padding: 8px')).middle).toEqual({
      top: 8,
      bottom: 8,
      content: expect.any(Number),
    })
    expect(boxLookOf(box('align-content: end')).middle).toMatchObject({ end: true })
    expect(boxLookOf(box('align-content: start')).middle).toBeUndefined()
    expect(boxLookOf(box('')).middle).toBeUndefined()
  })

  // The order a side's own padding is read in against padding is the browser's (the e2e checks it);
  // jsdom drops a side written after the shorthand, so this reads the sides alone.
  it('LANG-004, FP-017 sets the text in by each side’s own padding', () => {
    expect(boxLookOf(box('padding-left: 24px; padding-right: 8px')).inset).toEqual({
      left: 24,
      right: 8,
    })
    expect(boxLookOf(box('padding-right: 12px')).inset).toEqual({ left: 0, right: 12 })
    expect(
      boxLookOf(box('align-content: center; padding-top: 20px; padding-bottom: 4px')).middle,
    ).toMatchObject({ top: 20, bottom: 4 })
  })

  it('keeps the places measured when the box holds a picture beside its text', () => {
    expect(
      boxLookOf(box('align-content: center', 'Text <img alt="" src="data:,">')).middle,
    ).toBeUndefined()
  })

  it('anchors the text box in its middle or at its foot', async () => {
    const at = (look: NonNullable<Frame['look']>): Frame => ({
      x: 100,
      y: 100,
      w: 600,
      h: 400,
      r: 0,
      look,
      paragraphs: [paragraph('Held', 180)],
      pictures: [],
    })
    const xml = await slideXml([
      at({ middle: { top: 0, bottom: 0, content: 180 } }),
      at({ middle: { top: 0, bottom: 0, content: 356, end: true } }),
      at({}),
    ])
    expect(shapes(xml).map(({ anchor, spaceBefore }) => [anchor, spaceBefore])).toEqual([
      ['ctr', undefined],
      ['b', undefined],
      ['t', undefined],
    ])
  })

  it('EXP-002 writes the space above the first paragraph as the top inset, which every reader keeps', async () => {
    const xml = await slideXml([
      {
        x: 100,
        y: 100,
        w: 600,
        h: 400,
        r: 0,
        paragraphs: [paragraph('Lowered', 128), paragraph('Next', 20)],
        pictures: [],
      },
    ])
    const [box] = shapes(xml)
    expect(box?.anchor).toBe('t')
    expect(box?.spaceBefore).toBeUndefined()
    expect(box?.top).toBe(128)
    // The paragraphs after it keep their own space before.
    expect(xml).toContain('<a:spcBef><a:spcPts val="1500"/>')
  })
})

describe('LANG-004, EXP-002: a line on one side of a box goes to PowerPoint on that side', () => {
  const box = (style: string) => {
    const element = document.createElement('div')
    element.className = 'box koma'
    element.setAttribute('style', style)
    element.innerHTML = '<p>Text</p>'
    document.body.append(element)
    return element
  }

  it('reads each side’s own line, and one line all round only when the sides are alike', () => {
    expect(boxLookOf(box('border-bottom: 2px solid #2d287f')).sides).toEqual([
      { side: 'bottom', color: '2D287F', width: 2 },
    ])
    const two = boxLookOf(box('border-top: 3px solid #ff0000; border-right: 1px solid #00ff00'))
    expect(two.sides).toEqual([
      { side: 'top', color: 'FF0000', width: 3 },
      { side: 'right', color: '00FF00', width: 1 },
    ])
    // Alike all round: one line; a left side alone: the bar it already was.
    expect(boxLookOf(box('border: 2px solid #123456')).line).toEqual({ color: '123456', width: 2 })
    expect(boxLookOf(box('border-left: 4px solid #123456')).bar).toEqual({
      color: '123456',
      width: 4,
    })
    // As wide all round but in two colours: each side.
    const unlike = boxLookOf(box('border: 2px solid #123456; border-top-color: #ff0000'))
    expect(unlike.line).toBeUndefined()
    expect(unlike.sides?.map(({ side, color }) => [side, color])).toEqual([
      ['top', 'FF0000'],
      ['right', '123456'],
      ['bottom', '123456'],
      ['left', '123456'],
    ])
  })

  it('FP-021 reads the sides the format pane writes as one border-width', () => {
    const solid = 'border-style: solid; border-color: #2d287f'
    expect(boxLookOf(box(`${solid}; border-width: 0 0 2px 0`)).sides).toEqual([
      { side: 'bottom', color: '2D287F', width: 2 },
    ])
    expect(
      boxLookOf(box(`${solid}; border-width: 2px 0 2px 2px`)).sides?.map(({ side }) => side),
    ).toEqual(['top', 'bottom', 'left'])
    expect(boxLookOf(box(`${solid}; border-width: 0 0 0 3px`)).bar).toEqual({
      color: '2D287F',
      width: 3,
    })
    expect(boxLookOf(box(`${solid}; border-width: 2px`)).line).toEqual({
      color: '2D287F',
      width: 2,
    })
  })

  it('draws each side as a strip along the inside of its edge, turned with the box', async () => {
    const frame = (r: number): Frame => ({
      x: 100,
      y: 200,
      w: 600,
      h: 100,
      r,
      look: {
        sides: [
          { side: 'bottom', color: 'ABCDEF', width: 4 },
          { side: 'right', color: 'ABCDEF', width: 2 },
        ],
      },
      paragraphs: [paragraph('Ruled', 0)],
      pictures: [],
    })
    const strips = shapes(await slideXml([frame(0)])).filter((shape) => shape.filled)
    expect(strips.map(({ place }) => place)).toEqual([
      [100, 296, 600, 4],
      [698, 200, 2, 100],
    ])
    // Half a turn puts the bottom strip at the top, still a strip of the same size.
    const turned = shapes(await slideXml([frame(180)])).filter((shape) => shape.filled)
    expect(turned.map(({ place }) => place)).toEqual([
      [100, 200, 600, 4],
      [100, 200, 2, 100],
    ])
  })
})
