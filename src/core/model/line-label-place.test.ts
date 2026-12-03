import { describe, expect, it } from 'vitest'
import {
  labelRectAt,
  linePolyline,
  placeLineLabel,
  pointAlongPolyline,
  preferredSideForTangent,
  projectPointerOnPolyline,
} from './line-label-place'

describe('INS-017, INS-018: deterministic line label placement', () => {
  const page = { w: 1280, h: 720 }
  const labelSize = { w: 80, h: 24 }
  const fontSize = 20

  it('prefers center (1/2) and top for a horizontal line, right for a vertical line', () => {
    const horiz = placeLineLabel({
      polyline: [
        [200, 360],
        [800, 360],
      ],
      labelSize,
      fontSize,
      page,
    })
    expect(horiz.candidates).toHaveLength(6)
    expect(horiz.chosen.t).toBeCloseTo(0.5)
    // Moving right: left normal is (0, -1) = up (top).
    expect(horiz.chosen.side).toBe('left')
    expect(horiz.chosen.rect.y + horiz.chosen.rect.h).toBeLessThan(360)
    // Gap = 0.3 * 20 = 6px.
    expect(360 - (horiz.chosen.rect.y + horiz.chosen.rect.h)).toBeCloseTo(6, 5)

    // Right-to-left horizontal line: right normal is (0, -1) = up (top).
    const rtl = placeLineLabel({
      polyline: [
        [800, 360],
        [200, 360],
      ],
      labelSize,
      fontSize,
      page,
    })
    expect(rtl.chosen.side).toBe('right')
    expect(rtl.chosen.rect.y + rtl.chosen.rect.h).toBeLessThan(360)

    // Vertical downward line: left normal is (1, 0) = right.
    const vert = placeLineLabel({
      polyline: [
        [640, 100],
        [640, 600],
      ],
      labelSize,
      fontSize,
      page,
    })
    expect(vert.chosen.t).toBeCloseTo(0.5)
    expect(vert.chosen.side).toBe('left')
    expect(vert.chosen.rect.x).toBeGreaterThan(640)
    expect(vert.chosen.rect.x - 640).toBeCloseTo(6, 5)
  })

  it('uses the segment after an interior corner when t lands exactly on the corner', () => {
    // Two equal-length legs: (0,0)->(100,0) then (100,0)->(100,100). t=0.5 hits corner (100,0).
    const sample = pointAlongPolyline(
      [
        [0, 0],
        [100, 0],
        [100, 100],
      ],
      0.5,
    )
    expect(sample.point).toEqual([100, 0])
    expect(sample.segmentIndex).toBe(1)
    expect(sample.tangent).toEqual([0, 1])
    expect(preferredSideForTangent(sample.tangent)).toBe('left')
  })

  it('avoids obstacles, earlier labels, arrowheads, page overflow, margin, and crossing lines', () => {
    const poly: [number, number][] = [
      [200, 360],
      [800, 360],
    ]
    const topCenter = labelRectAt(poly, 0.5, 'left', labelSize, fontSize).rect
    // Block top-center with an obstacle -> should pick bottom-center (score +2 vs +1000).
    const avoidedObstacle = placeLineLabel({
      polyline: poly,
      labelSize,
      fontSize,
      page,
      obstacles: [topCenter],
    })
    expect(avoidedObstacle.chosen.t).toBeCloseTo(0.5)
    expect(avoidedObstacle.chosen.side).toBe('right')

    // Block bottom-center with an earlier label too -> moves to 1/3 top (score +5).
    const bottomCenter = labelRectAt(poly, 0.5, 'right', labelSize, fontSize).rect
    const avoidedEarlier = placeLineLabel({
      polyline: poly,
      labelSize,
      fontSize,
      page,
      obstacles: [topCenter],
      earlierLabels: [bottomCenter],
    })
    expect(avoidedEarlier.chosen.t).toBeCloseTo(1 / 3)
    expect(avoidedEarlier.chosen.side).toBe('left')

    // Crossing line through top-center (+200) pushes label to bottom-center (+2).
    const avoidedCross = placeLineLabel({
      polyline: poly,
      labelSize,
      fontSize,
      page,
      otherLines: [
        [
          [500, 200],
          [500, 355],
        ],
      ],
    })
    expect(avoidedCross.chosen.side).toBe('right')

    // Line near top edge of page: top side overflows page (+1000), so bottom is chosen.
    const nearTop = placeLineLabel({
      polyline: [
        [200, 10],
        [800, 10],
      ],
      labelSize,
      fontSize,
      page,
    })
    expect(nearTop.chosen.side).toBe('right')

    // Arrowhead at top-center avoids overlap.
    const avoidedHead = placeLineLabel({
      polyline: poly,
      labelSize,
      fontSize,
      page,
      arrowheads: [topCenter],
    })
    expect(avoidedHead.chosen.side).toBe('right')
  })

  it('honors partial and full explicit label-at / label-side overrides (INS-018)', () => {
    const poly: [number, number][] = [
      [200, 360],
      [800, 360],
    ]
    // label-at only: 2 candidates at 25%
    const atOnly = placeLineLabel({
      polyline: poly,
      labelSize,
      fontSize,
      page,
      labelAt: 0.25,
    })
    expect(atOnly.candidates).toHaveLength(2)
    expect(atOnly.chosen.t).toBeCloseTo(0.25)
    expect(atOnly.chosen.side).toBe('left')

    // label-side only: 3 candidates on right side
    const sideOnly = placeLineLabel({
      polyline: poly,
      labelSize,
      fontSize,
      page,
      labelSide: 'right',
    })
    expect(sideOnly.candidates).toHaveLength(3)
    expect(sideOnly.chosen.t).toBeCloseTo(0.5)
    expect(sideOnly.chosen.side).toBe('right')

    // Both explicit: placed even when overlapping an obstacle
    const both = placeLineLabel({
      polyline: poly,
      labelSize,
      fontSize,
      page,
      labelAt: 0.25,
      labelSide: 'left',
      obstacles: [{ x: 0, y: 0, w: 1280, h: 720 }],
    })
    expect(both.candidates).toHaveLength(1)
    expect(both.chosen.t).toBeCloseTo(0.25)
    expect(both.chosen.side).toBe('left')
  })

  it('samples elbow, curve, and smooth multi-point polylines deterministically', () => {
    const elbow = linePolyline({
      x1: 100,
      y1: 100,
      x2: 500,
      y2: 300,
      route: 'elbow',
      fromSide: 'right',
      toSide: 'left',
    })
    expect(elbow.length).toBeGreaterThanOrEqual(3)

    const curve = linePolyline({
      x1: 100,
      y1: 100,
      x2: 500,
      y2: 300,
      route: 'curve',
      fromSide: 'right',
      toSide: 'left',
    })
    expect(curve.length).toBe(33)

    const smooth = linePolyline({
      x1: 100,
      y1: 200,
      x2: 500,
      y2: 200,
      points: [
        [100, 200],
        [300, 100],
        [500, 200],
      ],
      smooth: true,
    })
    expect(smooth.length).toBe(33)
  })

  it('projects pointer onto polyline and snaps to 1/3, 1/2, 2/3 within snap distance (INS-018)', () => {
    const poly: [number, number][] = [
      [100, 300],
      [700, 300],
    ]
    const aboveQuarter = projectPointerOnPolyline(poly, [250, 260], 8)
    expect(aboveQuarter.t).toBeCloseTo(0.25)
    expect(aboveQuarter.side).toBe('left')
    expect(aboveQuarter.snapped).toBe(false)

    const belowMidSnap = projectPointerOnPolyline(poly, [405, 304], 8)
    expect(belowMidSnap.t).toBeCloseTo(0.5)
    expect(belowMidSnap.side).toBe('right')
    expect(belowMidSnap.snapped).toBe(true)
  })
})
