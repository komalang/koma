// @vitest-environment jsdom
import { expect, it } from 'vitest'
import { buildDeck } from '../core/model/deck'
import { renderSlide } from './slide'

it('draws safe element appearance and diagnoses unsupported declarations without losing the source', () => {
  const source =
    '[box #sample x=10% y=20% style="color: red; border-width: 2px; position: fixed": Example]\n'
  const deck = buildDeck(source, undefined)
  expect(
    deck.findings.some(
      (finding) => finding.code === 'bad-value' && finding.detail?.includes('position'),
    ),
  ).toBe(true)
  const page = deck.slides[0]
  if (!page) throw Error('missing page')
  const host = document.createElement('div')
  host.innerHTML = renderSlide(page)
  const box = host.querySelector<HTMLElement>('#sample')
  expect(box?.style.color).toBe('red')
  expect(box?.style.borderWidth).toBe('2px')
  expect(box?.style.position).toBe('absolute')
  expect(deck.slides[0]?.content.text).toContain('position: fixed')
})
