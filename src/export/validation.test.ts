// @vitest-environment jsdom
import { expect, it } from 'vitest'
import { buildDeck } from '../core/model/deck'
import { renderSlide } from '../render/slide'
import { assertExportable } from './validation'

it('permits supported animation through document validation', () => {
  const source =
    '===\ncss: |\n  @keyframes pulse{to{opacity:.5}}\n  title{animation:pulse 1s}\n===\n[title: A]\n'
  const deck = buildDeck(source, undefined)
  expect(() => assertExportable(deck)).not.toThrow()
})

it('LANG-006: unknown elements are drawn as plain boxes without preventing valid parts from being exported', () => {
  const source = '[title: Public]\n[theorem: Unresolved]\n'
  const deck = buildDeck(source, undefined)
  expect(() => assertExportable(deck)).not.toThrow()
  const html = deck.slides.map((slide) => renderSlide(slide)).join('')
  expect(html).toContain('Public')
  expect(html).toContain('Unresolved')
  expect(html).not.toContain('data-tag="theorem"')
  expect(deck.findings).toContainEqual(
    expect.objectContaining({ code: 'unknown-tag', level: 'error', line: 2 }),
  )
})

it('rejects malformed or duplicate settings rather than exporting partial settings', () => {
  for (const source of [
    '===\ntitle: "unterminated\n===\n[title: A]\n',
    '===\ntitle: A\ntitle: B\n===\n[title: A]\n',
  ]) {
    expect(() => assertExportable(buildDeck(source, undefined))).toThrow()
  }
})
