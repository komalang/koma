import { expect, it } from 'vitest'
import { buildDeck } from '../core/model/deck'
import { missingAlt } from './missing-alt'

const deck = (source: string) => buildDeck(source, undefined).slides

it('AST-001: counts the exported pictures with no alt written, picture lines with empty brackets included, by page', () => {
  const slides = deck(
    [
      '[title: Alt]',
      '[figure src="figures/a.png":]',
      '',
      '[figure src="figures/b.png" alt="The measured curve":]',
      '',
      '+++',
      '',
      '[figure src="figures/c.png" alt="":]',
      '',
      '+++',
      '',
      '[figure src="figures/d.png":]',
      '[figure src="figures/e.pdf#page=2":]',
      '',
      '![](figures/f.png)',
      '',
      '![The setup](figures/g.png)',
      '',
    ].join('\n'),
  )
  expect(missingAlt(slides)).toEqual({ count: 4, pages: [1, 3] })
})
