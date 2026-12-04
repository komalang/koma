import { expect, it } from 'vitest'
import type { Connector, Frame, MeasuredSlide } from './measure'
import { unheldEnds } from './unheld-ends'

const line = (unheld?: 1 | 2): Frame => ({
  x: 0,
  y: 0,
  w: 0,
  h: 0,
  r: 0,
  paragraphs: [],
  pictures: [],
  connector: {
    x1: 0,
    y1: 0,
    x2: 10,
    y2: 10,
    heads: ['none', 'none'],
    color: '000000',
    width: 1,
    ...(unheld ? { unheld } : {}),
  } satisfies Connector,
})
const box: Frame = { x: 0, y: 0, w: 10, h: 10, r: 0, paragraphs: [], pictures: [] }
const page = (...frames: Frame[]): Pick<MeasuredSlide, 'frames'> => ({ frames })

it('INS-014: ends off a side’s middle are counted for the deck, a line with both counting two', () => {
  expect(
    unheldEnds([page(box, line()), page(line(2)), page(box), page(line(1), line(1), line())]),
  ).toEqual({ count: 4, pages: [2, 4] })
})

it('INS-014: a deck whose lines all meet side middles, or have none, has nothing to say', () => {
  expect(unheldEnds([page(box, line()), page()])).toEqual({ count: 0, pages: [] })
  expect(unheldEnds([])).toEqual({ count: 0, pages: [] })
})
