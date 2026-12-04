// @vitest-environment jsdom
import { expect, it } from 'vitest'
import { buildDeck } from '../core/model/deck'
import { renderSlide } from './slide'

const drawn = (source: string) => {
  const deck = buildDeck(source, undefined)
  const slide = deck.slides[0]
  if (!slide) throw new Error('Expected a slide')
  const host = document.createElement('div')
  host.innerHTML = renderSlide(slide)
  return { host, findings: deck.findings }
}

it('LANG-030: a definition list is drawn as dl, dt and dd, with its marks inside', () => {
  const { host, findings } = drawn(
    '[main:\n  Superconducting\n  : Uses a **circuit**\n\n  Ion trap\n  : Uses ions\n  : Held by fields\n]\n',
  )
  const dl = host.querySelector('dl')
  expect(dl).not.toBeNull()
  expect([...(dl?.children ?? [])].map((c) => c.tagName)).toEqual(['DT', 'DD', 'DT', 'DD', 'DD'])
  expect(dl?.querySelector('dd strong')?.textContent).toBe('circuit')
  expect(host.querySelector('dt')?.textContent).toBe('Superconducting')
  expect(findings).toEqual([])
})

it('LANG-030: an element tag and a page setting are not read as a term and its description', () => {
  const { host } = drawn('[main:\n  A paragraph\n\n  [box: Inner]\n]\n')
  expect(host.querySelector('dl')).toBeNull()
})
