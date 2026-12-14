import { describe, expect, it } from 'vitest'
import { buildDeck } from '../../core/model/deck'
import type { LineLook } from '../box'
import { renderSlide } from '../slide'
import { curveSvg, curveWithHeadChords, runsOf } from './curve'

const html = (text: string) => {
  const slide = buildDeck(text).slides[0]
  if (!slide) throw new Error('no page')
  return renderSlide(slide)
}

const look = (arrow: LineLook['arrow']): LineLook => ({
  arrow,
  heads: { start: 'triangle', end: 'triangle' },
  sizes: { start: 'lg', end: 'lg' },
  width: 2,
  stroke: '',
})

describe('LANG-031: drawing a curve', () => {
  it('draws its points as an SVG path in its box, carrying its formula', () => {
    const drawn = html('[curve #c f="2*t-1" x=100px y=50px w=200px h=100px:]\n')
    expect(drawn).toMatch(/class="box koma curve"/)
    expect(drawn).toMatch(/data-tag="curve"/)
    expect(drawn).toContain('left:100px')
    const d = /class="line-hit" d="([^"]*)"/.exec(drawn)?.[1] ?? ''
    const runs = runsOf(d)
    expect(runs).toHaveLength(1)
    expect(runs[0]?.[0]).toEqual([0, 100])
    expect(runs[0]?.at(-1)).toEqual([200, 0])
    expect(drawn).toContain('data-curve="{&quot;f&quot;:&quot;2*t-1&quot;')
    expect(drawn).not.toContain('&quot;domain&quot;')
  })

  it('breaks the path where the formula has no value', () => {
    const drawn = html('[curve f="1/(t-0.5)/1000" x=0px y=0px w=100px h=100px:]\n')
    const d = /class="line-hit" d="([^"]*)"/.exec(drawn)?.[1] ?? ''
    expect(d.match(/M/g)).toHaveLength(2)
  })

  it('points a triangular head along the line from its base to its tip', () => {
    // A rising diagonal: its end head points up and right, at 45°.
    const svg = curveSvg(
      [
        [
          [0, 100],
          [50, 50],
          [100, 0],
        ],
      ],
      look('end'),
      100,
      100,
    )
    const points = /<polygon class="line-head"[^>]*points="([^"]*)"/.exec(svg)?.[1] ?? ''
    const [tip, left, right] = points.split(' ').map((p) => p.split(',').map(Number))
    expect(tip).toEqual([100, 0])
    const back = [
      ((left?.[0] ?? 0) + (right?.[0] ?? 0)) / 2,
      ((left?.[1] ?? 0) + (right?.[1] ?? 0)) / 2,
    ]
    // A large head is five times the 8/3 px a thin line's head is measured from (INS-011).
    const extent = (5 * 8) / 3
    expect(back[0] as number).toBeCloseTo(100 - extent / Math.SQRT2, 0)
    expect(back[1] as number).toBeCloseTo(extent / Math.SQRT2, 0)
    // The stroke stops short of the tip, under the head.
    const along = /class="line-path" d="([^"]*)"/.exec(svg)?.[1] ?? ''
    const end = runsOf(along)[0]?.at(-1) ?? [0, 0]
    expect(end[0]).toBeLessThan(100)
    expect(end[1]).toBeGreaterThan(0)
  })

  it('joins a bent stroke to the middle of a triangle base while keeping its tip', () => {
    const svg = curveSvg(
      [
        [
          [0, 20],
          [15, 50],
          [25, 0],
          [35, 0],
        ],
      ],
      look('end'),
      35,
      50,
    )
    const encoded = /data-head="triangle" points="([^"]*)"/.exec(svg)?.[1] ?? ''
    const [tip, left, right] = encoded.split(' ').map((point) => point.split(',').map(Number))
    const visible = /class="line-path" d="([^"]*)"/.exec(svg)?.[1] ?? ''
    const [x, y] = runsOf(visible)[0]?.at(-1) ?? []
    expect(tip).toEqual([35, 0])
    expect(
      Math.abs(((left?.[0] ?? 0) + (right?.[0] ?? 0)) / 2 - (x ?? Number.NaN)),
    ).toBeLessThanOrEqual(0.051)
    expect(
      Math.abs(((left?.[1] ?? 0) + (right?.[1] ?? 0)) / 2 - (y ?? Number.NaN)),
    ).toBeLessThanOrEqual(0.051)
    expect(y).toBeGreaterThan(0)
  })

  it('aims PowerPoint’s native triangle up the same chord and keeps the original endpoint', () => {
    const points = [
      [
        [0, 20],
        [15, 50],
        [25, 0],
        [35, 0],
      ] as const,
    ]
    const path = curveWithHeadChords(points, { end: (5 * 8) / 3 })[0]
    expect(path?.at(-1)).toEqual([35, 0])
    expect(path?.at(-2)?.[0]).toBeCloseTo(24.346, 2)
    expect(path?.at(-2)?.[1]).toBeCloseTo(3.269, 2)
    expect(points[0]?.[2]).toEqual([25, 0])
  })

  it('draws heads at both ends with arrow=both, and none without arrow', () => {
    const both = html('[curve f="t" arrow=both x=0px y=0px w=200px h=100px:]\n')
    expect(both.match(/class="line-head"/g)).toHaveLength(2)
    const none = html('[curve f="t" x=0px y=0px w=200px h=100px:]\n')
    expect(none).not.toContain('line-head')
    const stealth = html(
      '[curve .stealth-head f="t" arrow=end style="--head-size: sm" x=0px y=0px w=200px h=100px:]\n',
    )
    expect(stealth).toContain('data-head="stealth"')
  })

  it('draws an unreadable curve as an element to fix, with nothing in it', () => {
    const drawn = html('[curve f="nope(t)" x=0px y=0px w=200px h=100px:]\n')
    expect(drawn).toContain('box-invalid')
    expect(drawn).not.toContain('line-path')
  })

  it('draws a curve inside another element once the page knows its size', () => {
    const drawn = html('[box x=0px y=0px w=400px h=200px:\n  [curve f="t" w=100%:]\n]\n')
    expect(drawn).toMatch(/class="koma curve"[^>]*data-curve/)
    expect(drawn).toContain('aspect-ratio:4')
  })
})

describe('LANG-031: drawing the area under a curve', () => {
  const fillOf = (drawn: string) =>
    /<path class="curve-fill" d="([^"]*)" style="([^"]*)"/.exec(drawn)

  it('draws a closed fill to the baseline behind the line, in its colour and opacity', () => {
    const drawn = html(
      '[curve f="t" range=(-1, 1) fill="rgba(37,99,235,0.18)" fill-opacity=0.5 x=0px y=0px w=100px h=50px:]\n',
    )
    const fill = fillOf(drawn)
    expect(fill?.[2]).toBe('fill:rgba(37,99,235,0.18);fill-opacity:0.5')
    const [ring] = runsOf(fill?.[1] ?? '')
    // Closed at 0, the middle of the box, below its first point and its last.
    expect(ring?.[0]).toEqual([0, 25])
    expect(ring?.[1]).toEqual([0, 25])
    expect(ring?.at(-2)).toEqual([100, 0])
    expect(ring?.at(-1)).toEqual([100, 25])
    expect(ring).toHaveLength(103)
    expect(drawn.indexOf('curve-fill')).toBeLessThan(drawn.indexOf('line-path'))
    expect(drawn).toContain('&quot;fill&quot;:{&quot;color&quot;')
  })

  it('closes the fill at the bottom of a range without 0, or at an explicit baseline', () => {
    const bottom = html('[curve f="t+2" range=(2, 4) fill=teal x=0px y=0px w=100px h=50px:]\n')
    expect(runsOf(fillOf(bottom)?.[1] ?? '')[0]?.[0]).toEqual([0, 50])
    const written = html(
      '[curve f="t" range=(0, 1) baseline=1 fill=primary x=0px y=0px w=100px h=50px:]\n',
    )
    expect(runsOf(fillOf(written)?.[1] ?? '')[0]?.[0]).toEqual([0, 0])
    expect(fillOf(written)?.[2]).toBe('fill:var(--koma-primary)')
  })

  it('fills each run apart where the formula breaks, and draws no fill for a bad baseline', () => {
    const broken = html('[curve f="1/(t-0.5)/1000" fill=teal x=0px y=0px w=100px h=100px:]\n')
    expect(fillOf(broken)?.[1]?.match(/M/g)).toHaveLength(2)
    const bad = html('[curve f="t" baseline="x" fill=teal x=0px y=0px w=100px h=50px:]\n')
    expect(bad).not.toContain('curve-fill')
    expect(bad).toContain('line-path')
  })

  it('draws the fill alone with stroke=none: no line and no heads', () => {
    const drawn = html(
      '[curve f="t" fill=teal stroke=none arrow=end x=0px y=0px w=100px h=50px:]\n',
    )
    expect(drawn).toContain('curve-fill')
    expect(drawn).toContain('line-hit')
    expect(drawn).not.toContain('line-path')
    expect(drawn).not.toContain('line-head')
  })

  it('carries its fill to a curve drawn again at its size', () => {
    const svg = curveSvg(
      [
        [
          [0, 10],
          [50, 0],
        ],
      ],
      look('none'),
      50,
      20,
      {
        range: [0, 1],
        fill: { color: 'teal', baseline: 0 },
      },
    )
    expect(svg).toContain('<path class="curve-fill" d="M0,20L0,10L50,0L50,20" style="fill:teal"/>')
  })
})
