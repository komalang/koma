// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { buildDeck } from '../core/model/deck'
import { prepareHtmlSnapshot } from './html'

/**
 * jsdom lays nothing out, so `fitSlots` cannot place a line here: in its place it is followed by
 * what a browser's fitting gives lines, labels, curves and charts, on the drawn copy only.
 */
vi.mock('../render/fit', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../render/fit')>()
  return {
    ...actual,
    fitSlots: (root: Parameters<typeof actual.fitSlots>[0]) => {
      actual.fitSlots(root)
      const all = (selector: string) =>
        (Array.isArray(root) ? root : [root]).flatMap((one) => [
          ...(one as ParentNode).querySelectorAll<HTMLElement>(selector),
        ])
      for (const line of all('.slide .koma.line')) {
        line.style.setProperty('left', '320px', 'important')
        line.style.setProperty('top', '410px', 'important')
        line.dataset.ends = '0 0 900 260'
        line.querySelector('svg.line-stroke')?.setAttribute('data-settled', 'line')
        const label = line.querySelector<HTMLElement>(':scope > .line-label')
        if (label) {
          label.style.left = '450px'
          label.dataset.placedSide = 'left'
        }
      }
      for (const curve of all('.slide .koma.curve svg.line-stroke'))
        curve.setAttribute('data-settled', 'curve')
      for (const chart of all('.slide .koma-chart'))
        chart.innerHTML = '<svg class="koma-chart-svg" data-settled="chart"></svg>'
    },
  }
})

afterEach(() => {
  document.body.replaceChildren()
})

const SOURCE = [
  '[title: Fictional flow]',
  '[box #a x=100px y=300px w=300px: Alpha beta gamma delta]',
  '[box #b x=1400px y=700px w=300px: Omega]',
  '[line from=#a to=#b: Flows]',
  '[curve f="2*t-1" x=100px y=800px w=400px h=200px:]',
  '[chart type=bar x=1000px y=100px w=600px h=400px:',
  '  k,v',
  '  a,1',
  '  b,2',
  ']',
  '',
].join('\n')

describe('EXP-003: the prepared pages hold lines, curves and charts as fitting drew them', () => {
  it('copies each settled line, its label, each curve and each chart into the content, with no script', async () => {
    const snapshot = await prepareHtmlSnapshot(buildDeck(SOURCE, undefined), {})
    const content = snapshot.content
    const line = content.querySelector<HTMLElement>('.slide .koma.line')
    expect(line?.style.getPropertyValue('left')).toBe('320px')
    expect(line?.style.getPropertyPriority('left')).toBe('important')
    expect(line?.style.getPropertyValue('top')).toBe('410px')
    expect(line?.dataset.ends).toBe('0 0 900 260')
    expect(line?.querySelector('svg.line-stroke')?.getAttribute('data-settled')).toBe('line')
    const label = line?.querySelector<HTMLElement>(':scope > .line-label')
    expect(label?.style.left).toBe('450px')
    expect(label?.dataset.placedSide).toBe('left')
    expect(label?.textContent).toContain('Flows')
    expect(
      content.querySelector('.slide .koma.curve svg.line-stroke')?.getAttribute('data-settled'),
    ).toBe('curve')
    expect(content.querySelector('.slide .koma-chart svg')?.getAttribute('data-settled')).toBe(
      'chart',
    )
    // Each is taken once, at its place, and the boxes the line meets are kept.
    expect(content.querySelectorAll('.slide .koma.line')).toHaveLength(1)
    expect(content.querySelectorAll('.slide .koma-chart')).toHaveLength(1)
    expect(content.querySelector('[data-koma-id="a"]')?.textContent).toContain('Alpha')
    // The written file holds the same drawing.
    expect(snapshot.markup).toContain('data-settled="line"')
    expect(snapshot.markup).toContain('data-settled="chart"')
  })
})
