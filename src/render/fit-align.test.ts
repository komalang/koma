import { expect, it } from 'vitest'
import { alignOf } from './fit'

it('LANG-023: a centre or an end of align-content moves a frame’s content; anything else does not', () => {
  for (const value of ['center', 'safe center', 'unsafe center'])
    expect(alignOf(value)).toBe('center')
  for (const value of ['end', 'safe end', 'flex-end']) expect(alignOf(value)).toBe('end')
  for (const value of ['normal', 'start', 'safe start', 'flex-start', 'stretch', 'space-between'])
    expect(alignOf(value)).toBeUndefined()
})
