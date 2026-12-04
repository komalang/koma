import { describe, expect, it } from 'vitest'
import { connectedEnds } from './connect'

const line = (at: number) => ({
  x1: 0,
  y1: 0,
  x2: 500,
  y2: 500,
  from: { id: 'a', side: 'top' as const, at },
})

describe('LANG-041 INS-010: an end placed along a shape’s side stops on its outline', () => {
  it('on an ellipse, the end along its top is on the curve, not the bounding box', () => {
    const rect = { x: 0, y: 0, w: 200, h: 100, outline: { kind: 'ellipse' as const } }
    // The middle of the side is on the ellipse already.
    expect(connectedEnds(line(0.5), rect, undefined)).toMatchObject({ x1: 100, y1: 0 })
    // A quarter along: x = 50, the curve is 50·(1 − √(1 − 0.25)) below the top.
    const { x1, y1 } = connectedEnds(line(0.25), rect, undefined)
    expect(x1).toBe(50)
    expect(y1).toBeCloseTo(50 * (1 - Math.sqrt(0.75)), 6)
  })

  it('on a rounded rectangle, an end within a corner stops on the arc; elsewhere on the edge', () => {
    const rect = { x: 0, y: 0, w: 200, h: 100, outline: { kind: 'rect' as const, radius: 40 } }
    expect(connectedEnds(line(0.5), rect, undefined).y1).toBe(0)
    // 10 px from the left: 30 px into a 40 px corner.
    const { y1 } = connectedEnds(line(0.05), rect, undefined)
    expect(y1).toBeCloseTo(40 - Math.sqrt(40 * 40 - 30 * 30), 6)
    // A plain box keeps its edge.
    expect(connectedEnds(line(0.05), { x: 0, y: 0, w: 200, h: 100 }, undefined).y1).toBe(0)
  })
})
