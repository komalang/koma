// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import { cleanSvg, isDiagramKind } from './diagram'

describe('cleanSvg', () => {
  it('DGM-003: a diagram keeps its drawing and loses anything that could run or reach out', () => {
    const svg = [
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10" onload="alert(1)">',
      '<style>body { display: none }</style>',
      '<script>alert(2)</script>',
      '<defs><marker id="arrow"><path d="M0 0L5 5"/></marker></defs>',
      '<a href="javascript:alert(3)"><text>link</text></a>',
      '<path d="M1 1L9 9" style="fill: url(&quot;https://example.com/track&quot;); stroke: rgb(1, 2, 3)" marker-end="url(#arrow)" onclick="alert(4)"/>',
      '<foreignObject><div>html</div></foreignObject>',
      '</svg>',
    ].join('')
    const clean = cleanSvg(svg)
    expect(clean).toContain('<path d="M1 1L9 9"')
    expect(clean).toContain('marker-end="url(#arrow)"')
    expect(clean).toContain('stroke: rgb(1, 2, 3)')
    expect(clean).toContain('<text>link</text>')
    for (const danger of [
      '<style',
      '<script',
      'onload',
      'onclick',
      'javascript:',
      'example.com',
      'foreignObject',
    ]) {
      expect(clean).not.toContain(danger)
    }
  })
})

describe('diagrams', () => {
  it('DGM-007: diagrams are drawn by kind, from a table that more kinds can join', () => {
    expect(isDiagramKind('mermaid')).toBe(true)
    expect(isDiagramKind('python')).toBe(false)
  })
})
