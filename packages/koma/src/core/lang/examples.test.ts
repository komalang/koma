import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { formatKoma } from './format'
import { readText } from './text'

// The made-up talk used for demonstrations (examples/demo).
const talk = readFileSync(
  new URL('../../../../../examples/demo/echo-study.koma', import.meta.url),
  'utf8',
)

describe('the demonstration talk', () => {
  it('LANG-015: reads with nothing to report, five pages', () => {
    const { tree, findings } = readText(talk)
    expect(findings).toEqual([])
    expect(tree.children).toHaveLength(5)
  })

  it('LANG-019: is written in the standard form already', () => {
    expect(formatKoma(talk).changes).toEqual([])
  })
})
