// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  columnFindings,
  firstOverflowing,
  markColumnOverflow,
  markFlowColumns,
  splitAcrossColumns,
} from './flow-columns'

/** Columns as a browser computes them, read off a `data-test-columns` attribute. */
function stubColumns() {
  const real = window.getComputedStyle.bind(window)
  vi.stubGlobal('getComputedStyle', (element: Element) => {
    const style = real(element)
    const [count = 'auto', width = 'auto', fill = 'balance'] = (
      element.getAttribute('data-test-columns') ?? ''
    ).split(' ')
    return new Proxy(style, {
      get(target, key) {
        if (key === 'columnCount') return count
        if (key === 'columnWidth') return width
        if (key === 'columnFill') return fill
        const value = Reflect.get(target, key)
        return typeof value === 'function' ? value.bind(target) : value
      },
    })
  })
}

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

afterEach(() => {
  vi.unstubAllGlobals()
  document.body.innerHTML = ''
})

describe('flow columns as drawn (LYT-019, LYT-021, LYT-022)', () => {
  it('LYT-019: an element, a slot and the page flow with more than one column are marked; col and row are not', () => {
    stubColumns()
    document.body.innerHTML = `<section class="slide">
      <div class="flow koma-page-flow" id="page" data-test-columns="2">
        <div class="koma" data-tag="ws-sheet" id="sheet" data-test-columns="auto 12em"></div>
        <div class="koma" data-tag="box" id="plain"></div>
        <div class="koma-split" data-axis="x"><div class="koma" data-tag="col" id="col" data-test-columns="2"></div></div>
        <div class="koma" data-tag="row" id="row" data-test-columns="3"></div>
      </div>
      <div class="box koma slot" data-slot="main" id="main" data-test-columns="2"></div>
    </section>`
    markFlowColumns(document)
    const marked = [...document.querySelectorAll('[data-flow-columns]')].map((e) => e.id)
    expect(marked).toEqual(['page', 'sheet', 'main'])
    // A change of CSS takes the mark away at the next drawing.
    document.getElementById('sheet')?.removeAttribute('data-test-columns')
    markFlowColumns(document)
    expect(document.getElementById('sheet')?.hasAttribute('data-flow-columns')).toBe(false)
  })

  it('LYT-021: column-fill with no height to fill is marked, and said as column-fill-unused', () => {
    stubColumns()
    document.body.innerHTML = `<section class="slide">
      <div class="flow koma-page-flow">
        <div class="koma" data-tag="box" id="filled" data-from="0" data-test-columns="2 auto auto"></div>
      </div>
      <div class="box koma" data-tag="box" id="free" data-free="">
        <div class="koma" data-tag="box" id="loose" data-from="9" data-test-columns="2 auto auto"></div>
      </div>
      <div class="box koma" data-tag="box" style="height: 200px">
        <div class="koma" data-tag="box" id="sized" data-test-columns="2 auto auto"></div>
      </div>
    </section>`
    markFlowColumns(document)
    const unused = [...document.querySelectorAll('[data-column-fill-unused]')].map((e) => e.id)
    expect(unused).toEqual(['loose'])
    expect(columnFindings(document)).toEqual([
      expect.objectContaining({ code: 'column-fill-unused', detail: 'box #loose column-fill' }),
    ])
  })

  it('LYT-021: the first item drawn past the last column or below the bottom does not fit', () => {
    document.body.innerHTML = `<section class="slide">
      <div class="koma" data-tag="ws-sheet" data-koma-id="sheet" data-flow-columns="">
        <div class="koma" data-tag="ws-problem" id="a"></div>
        <p id="b">Text</p>
        <div class="koma" data-tag="ws-problem" id="c" data-koma-id="third"></div>
        <div class="koma" data-tag="ws-problem" id="d"></div>
      </div>
    </section>`
    const sheet = document.querySelector<HTMLElement>('[data-flow-columns]') as HTMLElement
    Object.defineProperty(sheet, 'offsetWidth', { value: 600 })
    draw(sheet, rect(0, 0, 600, 400))
    draw(document.getElementById('a') as Element, rect(0, 0, 290, 200))
    draw(document.getElementById('b') as Element, rect(0, 210, 290, 190), rect(310, 0, 290, 50))
    draw(document.getElementById('c') as Element, rect(620, 0, 290, 300))
    draw(document.getElementById('d') as Element, rect(620, 310, 290, 50))
    expect(firstOverflowing(sheet)?.id).toBe('c')
    markColumnOverflow(document)
    expect(sheet.hasAttribute('data-column-overflow')).toBe(true)
    expect(document.querySelector('[data-column-overflow-item]')?.id).toBe('c')
    expect(columnFindings(document)).toEqual([
      expect.objectContaining({
        code: 'column-overflow',
        detail: 'ws-problem #third in ws-sheet #sheet',
      }),
    ])
    // Once it fits, the marks are taken away.
    draw(document.getElementById('c') as Element, rect(310, 60, 290, 100))
    draw(document.getElementById('d') as Element, rect(310, 170, 290, 50))
    markColumnOverflow(document)
    expect(sheet.hasAttribute('data-column-overflow')).toBe(false)
    expect(document.querySelector('[data-column-overflow-item]')).toBeNull()
  })

  it('LYT-022: an item drawn in two columns is split across them; one drawn in one is not', () => {
    document.body.innerHTML = `<section class="slide"><div data-flow-columns="">
      <div class="koma" id="split"></div><div class="koma" id="whole"></div>
    </div><div class="koma" id="outside"></div></section>`
    draw(document.getElementById('split') as Element, rect(0, 300, 290, 100), rect(310, 0, 290, 80))
    draw(document.getElementById('whole') as Element, rect(310, 90, 290, 40))
    draw(document.getElementById('outside') as Element, rect(0, 0, 10, 10), rect(20, 0, 10, 10))
    expect(splitAcrossColumns(document.getElementById('split') as Element)).toBe(true)
    expect(splitAcrossColumns(document.getElementById('whole') as Element)).toBe(false)
    expect(splitAcrossColumns(document.getElementById('outside') as Element)).toBe(false)
  })
})
