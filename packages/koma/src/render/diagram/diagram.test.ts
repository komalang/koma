// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest'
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

describe('Mermaid drawings', () => {
  it('DGM-004 UI-004: borders and lines are one solid slide colour, never a gradient', async () => {
    // jsdom measures no text; a fixed size per letter is enough to lay a diagram out.
    const svgElement = window.SVGElement.prototype as unknown as Record<string, unknown>
    svgElement.getBBox = function (this: Element) {
      return { x: 0, y: 0, width: (this.textContent ?? '').length * 8, height: 16 }
    }
    svgElement.getComputedTextLength = function (this: Element) {
      return (this.textContent ?? '').length * 8
    }
    const sheet = document.createElement('style')
    sheet.textContent = `
      body { color: #ff0000; background: #101010; }
      .slide { color: #e6e9ef; background-color: #14181f; }
      .slide pre { background-color: #232a35; }
    `
    document.head.append(sheet)
    const { default: library } = await import('mermaid')
    const render = vi.spyOn(library, 'render')
    const { drawMermaid } = await import('./mermaid')
    try {
      for (const [index, source] of [
        'flowchart LR\n  A --> B\n  subgraph S\n    B\n  end',
        'stateDiagram-v2\n  [*] --> Open\n  Open --> Closed',
      ].entries()) {
        await drawMermaid(source, `solid-${index}`)
        const drawn = await render.mock.results[index]?.value
        const svg: string = drawn.svg
        expect(svg).not.toContain('linearGradient')
        expect(svg).not.toMatch(/url\([^)]*-gradient\)/)
        expect(svg).not.toContain(' data-look="neo"')
        expect(svg).toContain(' data-look="classic"')
        // The style sheet that is moved onto each element strokes nodes in the slide's ink.
        expect(svg).toMatch(
          /\.node rect[^{]*\{[^}]*stroke:rgb\(230, 233, 239\);stroke-width:1\.5px/,
        )
        expect(svg).not.toContain('rgb(255, 0, 0)')
      }
    } finally {
      render.mockRestore()
      sheet.remove()
    }
  })
})
