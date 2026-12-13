import assert from 'node:assert/strict'
import test from 'node:test'
import { loadSource } from './load-source.mjs'

const { shownSlideAt } = await loadSource('cursor-slide')

const deck = [
  '===', //                       0  deck settings belong to the first slide
  'theme: talk',
  '===',
  '[title: One]', //              3
  '```',
  '  +++', //                     5  indented: stays in the code
  '```',
  '',
  '"""',
  'Notes with --- inside.', //    9
  '"""',
  '+++', //                       11 the separator opens slide two
  '---',
  'skip: true',
  '---',
  '[title: Skipped]', //          15
  '+++',
  '[title: Three]', //            17
  '',
].join('\n')

const offsetOfLine = (line) =>
  deck
    .split('\n')
    .slice(0, line)
    .reduce((sum, text) => sum + text.length + 1, 0)

test('The cursor line maps to the shown slide with Koma slide spans', () => {
  assert.equal(shownSlideAt(deck, offsetOfLine(0)), 0)
  assert.equal(shownSlideAt(deck, offsetOfLine(3)), 0)
  assert.equal(shownSlideAt(deck, offsetOfLine(5)), 0, 'an indented +++ in a fence is code')
  assert.equal(shownSlideAt(deck, offsetOfLine(9)), 0, '--- inside notes is not a boundary')
  assert.equal(shownSlideAt(deck, offsetOfLine(17) + 3), 1, 'counts only shown slides')
  assert.equal(shownSlideAt(deck, deck.length), 1)
})

test('A skipped slide maps to the next shown one, as the preview pages', () => {
  assert.equal(shownSlideAt(deck, offsetOfLine(15)), 1)
})
