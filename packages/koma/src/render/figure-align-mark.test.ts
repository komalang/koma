// @vitest-environment jsdom
import { afterEach, expect, it } from 'vitest'
import { markAlignedFrames } from './fit'

afterEach(() => {
  document.body.replaceChildren()
})

it('LANG-039: a figure alone in a column is not marked apart; its column is', () => {
  document.body.innerHTML = `<section class="slide"><div class="koma-split" data-axis="x">
    <div class="koma" data-tag="col" id="column" style="align-content: end"><div class="koma" data-tag="figure" id="alone" style="align-content: center"></div></div>
  </div></section>`
  markAlignedFrames(document)
  expect(document.getElementById('alone')?.dataset.align).toBeUndefined()
  expect(document.getElementById('column')?.dataset.align).toBe('end')
})
