// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { flowColumnRulesOf } from './measure/measure-page'
import type { Frame } from './measure/measure-types'
import { columnParts } from './nested-columns'
import { isPptxLimit } from './pptx/pptx-limit'
import { flowColumnItems } from './unheld-ends'

const rect = (left: number, top: number, width: number, height: number) =>
  ({
    left,
    top,
    width,
    height,
    right: left + width,
    bottom: top + height,
    x: left,
    y: top,
  }) as DOMRect

function draw(element: Element, ...rects: DOMRect[]) {
  element.getBoundingClientRect = () => rects[0] ?? rect(0, 0, 0, 0)
  element.getClientRects = () => rects as unknown as DOMRectList
}

/** A sheet in two columns with a 1px rule, as a browser computes it. */
function stubSheet() {
  const real = window.getComputedStyle.bind(window)
  vi.stubGlobal('getComputedStyle', (element: Element) => {
    const style = real(element)
    const sheet = element.hasAttribute('data-flow-columns')
    const values: Record<string, string> = sheet
      ? {
          columnCount: '2',
          columnWidth: 'auto',
          columnGap: '20px',
          columnRuleStyle: 'solid',
          columnRuleWidth: '1px',
          columnRuleColor: 'rgb(138, 146, 155)',
          columnFill: 'balance',
          overflowX: 'visible',
          overflowY: 'visible',
        }
      : { columnSpan: element.classList.contains('span') ? 'all' : 'none' }
    return new Proxy(style, {
      get(target, key) {
        if (typeof key === 'string' && key in values) return values[key]
        const value = Reflect.get(target, key)
        return typeof value === 'function' ? value.bind(target) : value
      },
    })
  })
}

function page(split: boolean) {
  document.body.innerHTML = `<section class="slide"><div class="flow slot koma" data-slot="main" id="main">
    <div class="koma" data-tag="ws-sheet" id="sheet" data-flow-columns="">
      <div class="koma span" data-tag="ws-topic" id="topic">Topic</div>
      <div class="koma" data-tag="ws-problem" data-koma-id="first" id="first"><p>One</p></div>
      <div class="koma" data-tag="ws-problem" id="second"><p>Two</p></div>
      <div class="koma" data-tag="ws-problem" id="third"><p>Three</p></div>
    </div>
  </div></section>`
  const at = (id: string) => document.getElementById(id) as HTMLElement
  draw(document.querySelector('.slide') as Element, rect(0, 0, 820, 1000))
  draw(at('main'), rect(0, 0, 820, 1000))
  draw(at('sheet'), rect(0, 0, 820, 400))
  draw(at('topic'), rect(0, 0, 820, 40))
  draw(at('first'), rect(0, 50, 400, 150))
  draw(
    at('second'),
    ...(split ? [rect(0, 210, 400, 190), rect(420, 50, 400, 60)] : [rect(0, 210, 400, 100)]),
  )
  draw(at('third'), rect(420, 50 + (split ? 70 : 0), 400, 100))
  return at('main')
}

afterEach(() => {
  vi.unstubAllGlobals()
  document.body.innerHTML = ''
})

describe('flow columns in PowerPoint (LYT-023)', () => {
  it('LYT-023: each item is written where it is drawn, marked as no longer flowing on', () => {
    stubSheet()
    const parts = columnParts(page(false), 1)
    expect(
      parts?.map(({ element, flowColumn }) => [element.id || element.localName, !!flowColumn]),
    ).toEqual([
      ['main', false],
      ['sheet', false],
      ['topic', true],
      ['first', true],
      ['second', true],
      ['third', true],
    ])
  })

  it('LYT-023: an item split across columns is refused with pptx-limit, naming it', () => {
    stubSheet()
    let refused: unknown
    try {
      columnParts(page(true), 3)
    } catch (error) {
      refused = error
    }
    expect(isPptxLimit(refused)).toBe(true)
    expect((refused as Error).message).toBe(
      'PowerPoint cannot hold page 3: [ws-problem] split across text columns; write break-inside: avoid on it. Use HTML or PDF.',
    )
  })

  it('LYT-023: the column rule is a line in the middle of the gap, as long as the column set', () => {
    stubSheet()
    const main = page(false)
    expect(flowColumnRulesOf(main.closest('.slide') as HTMLElement)).toEqual([
      { x1: 410, y1: 50, x2: 410, y2: 310, width: 1, color: '8A929B' },
    ])
  })

  it('LYT-023: the export notice counts the items written from flow columns, by page', () => {
    const frame = (flowColumn: boolean): Frame => ({
      x: 0,
      y: 0,
      w: 1,
      h: 1,
      r: 0,
      paragraphs: [],
      pictures: [],
      ...(flowColumn ? { flowColumn: true as const } : {}),
    })
    expect(
      flowColumnItems([
        { frames: [frame(false)] },
        { frames: [frame(true), frame(true), frame(false)] },
      ]),
    ).toEqual({ count: 2, pages: [2] })
  })
})
