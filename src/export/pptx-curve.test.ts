import { describe, expect, it } from 'vitest'
import { curveXml, withConnectors } from './pptx/pptx-connectors'
import { pxToEmu } from './units'

const CURVE = {
  runs: [
    [
      [100, 200],
      [150, 150],
      [200, 180],
    ],
    [
      [250, 100],
      [300, 120],
    ],
  ] as [number, number][][],
  heads: ['none', 'stealth'] as ['none', 'stealth'],
  sizes: ['lg', 'sm'] as ['lg', 'sm'],
  color: '2D287F',
  width: 3,
}

describe('LANG-031: a curve in PowerPoint', () => {
  it('is a freeform through its points over the rectangle around them, a new start at a break', () => {
    const xml = curveXml('7', 'Curve 7', CURVE)
    expect(xml).toContain(
      `<a:off x="${pxToEmu(100)}" y="${pxToEmu(100)}"/><a:ext cx="${pxToEmu(200)}" cy="${pxToEmu(100)}"/>`,
    )
    expect(xml).toContain(`<a:path w="${pxToEmu(200)}" h="${pxToEmu(100)}" fill="none">`)
    expect(xml.match(/<a:moveTo>/g)).toHaveLength(2)
    expect(xml.match(/<a:lnTo>/g)).toHaveLength(3)
    expect(xml).toContain(`<a:moveTo><a:pt x="0" y="${pxToEmu(100)}"/></a:moveTo>`)
    expect(xml).toContain('<a:noFill/>')
  })

  it('has its heads as line ends, in their shapes and sizes', () => {
    const xml = curveXml('7', 'Curve 7', CURVE)
    expect(xml).not.toContain('<a:headEnd')
    expect(xml).toContain('<a:tailEnd type="stealth" w="sm" len="sm"/>')
    expect(xml).toContain('<a:srgbClr val="2D287F"/>')
  })

  it('replaces the placeholder written for it, keeping its id', () => {
    const slide =
      '<p:spTree><p:sp><p:nvSpPr><p:cNvPr id="4" name="koma-curve-0"/></p:nvSpPr></p:sp></p:spTree>'
    const xml = withConnectors(slide, {
      lines: new Map(),
      holders: new Map(),
      curves: new Map([['koma-curve-0', CURVE]]),
    })
    expect(xml).toContain('<p:cNvPr id="4" name="Curve 4"/>')
    expect(xml).toContain('<a:custGeom>')
    expect(xml).not.toContain('koma-curve-0')
  })
})

describe('EXP-002, INS-010: a faded line or curve keeps its fading in PowerPoint', () => {
  it('writes the stroke opacity as the colour’s alpha, heads and all', () => {
    const xml = curveXml('7', 'Curve 7', { ...CURVE, opacity: 0.4 })
    expect(xml).toContain('<a:srgbClr val="2D287F"><a:alpha val="40000"/></a:srgbClr>')
    expect(xml).toContain('<a:tailEnd type="stealth" w="sm" len="sm"/>')
  })

  it('writes an opaque stroke with no alpha', () => {
    expect(curveXml('7', 'Curve 7', CURVE)).not.toContain('<a:alpha')
  })

  it('fades a connector’s stroke the same way', () => {
    const slide =
      '<p:spTree><p:sp><p:nvSpPr><p:cNvPr id="4" name="koma-connector-0"/></p:nvSpPr></p:sp></p:spTree>'
    const line = {
      x1: 100,
      y1: 100,
      x2: 100,
      y2: 300,
      heads: ['none', 'none'] as ['none', 'none'],
      color: '808080',
      width: 2,
      opacity: 0.4,
    }
    const xml = withConnectors(slide, {
      lines: new Map([['koma-connector-0', line]]),
      holders: new Map(),
    })
    expect(xml).toContain('<p:cxnSp>')
    expect(xml).toContain('<a:srgbClr val="808080"><a:alpha val="40000"/></a:srgbClr>')
  })
})

describe('LANG-031: a filled curve in PowerPoint', () => {
  const RING: [number, number][] = [
    [100, 250],
    [100, 200],
    [150, 150],
    [200, 180],
    [200, 250],
  ]
  const FILLED = {
    ...CURVE,
    runs: [CURVE.runs[0] as [number, number][]],
    heads: ['none', 'none'] as ['none', 'none'],
    fill: { rings: [RING], color: '2563EB', alpha: 0.18 },
  }

  it('draws the fill as a closed, unstroked path before the line, in its colour and alpha', () => {
    const xml = curveXml('7', 'Curve 7', FILLED)
    const fill = xml.indexOf('stroke="0"')
    const line = xml.indexOf('fill="none"')
    expect(fill).toBeGreaterThan(0)
    expect(fill).toBeLessThan(line)
    expect(xml).toContain('<a:close/>')
    expect(xml).toContain(
      '<a:solidFill><a:srgbClr val="2563EB"><a:alpha val="18000"/></a:srgbClr></a:solidFill>',
    )
    expect(xml).not.toContain('<a:noFill/><a:ln')
    // The rectangle reaches down to the baseline.
    expect(xml).toContain(`<a:ext cx="${pxToEmu(100)}" cy="${pxToEmu(100)}"/>`)
    expect(xml).toContain('<a:srgbClr val="2D287F"/>')
  })

  it('draws the fill alone, with no line, for stroke=none', () => {
    const xml = curveXml('7', 'Curve 7', { ...FILLED, noStroke: true })
    expect(xml).toContain('<a:ln><a:noFill/></a:ln>')
    expect(xml).not.toContain('fill="none"')
    expect(xml).not.toContain('2D287F')
    expect(xml.match(/<a:path /g)).toHaveLength(1)
  })

  it('writes an opaque fill with no alpha', () => {
    const xml = curveXml('7', 'Curve 7', { ...FILLED, fill: { rings: [RING], color: '2563EB' } })
    expect(xml).toContain('<a:solidFill><a:srgbClr val="2563EB"/></a:solidFill>')
  })
})
