// @vitest-environment jsdom
import { beforeAll, expect, it } from 'vitest'
import { buildDeck } from '../core/model/deck'
import { loadCharts } from '../render/chart/chart'
import { renderSlide } from '../render/slide'
import { drawnPictures } from './measure/measure-pictures'

beforeAll(() => loadCharts())

const place = { x: 0, y: 0, w: 1000, h: 600, r: 0 }

it('CHT-004: a .koma-chart that is not a chart element’s drawing is no chart to PowerPoint', () => {
  const holder = document.createElement('div')
  // As raw HTML would give it: a lookalike with what claims to be a chart, and malformed.
  holder.innerHTML = `<div class="box koma"><div class="html"><div class="koma-chart" data-chart='{"spec":{"type":"bar"}}'></div><div class="koma-chart" data-chart='{"spec":{"type":"pie","series":[{"points":7}]}}'></div></div></div>`
  document.body.append(holder)
  const box = holder.firstElementChild as HTMLElement
  expect(() => drawnPictures(box, place)).not.toThrow()
  expect(drawnPictures(box, place).filter((p) => p.kind === 'chart')).toEqual([])
})

it('CHT-004: a chart element’s drawing is a chart to PowerPoint', () => {
  const slide = buildDeck('[chart #c type=bar x=0px y=0px w=900px:\n  k,v\n  a,1\n]\n').slides[0]
  if (!slide) throw new Error('no page')
  const holder = document.createElement('div')
  holder.innerHTML = renderSlide(slide)
  document.body.append(holder)
  const chart = holder.querySelector<HTMLElement>('[data-tag="chart"]')
  if (!chart) throw new Error('not drawn')
  expect(drawnPictures(chart, place).filter((p) => p.kind === 'chart')).toHaveLength(1)
})
