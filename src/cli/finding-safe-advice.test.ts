import { expect, it } from 'vitest'
import { readText } from '../core/lang/text'
import { said } from './commands/findings'

it('CLI-010 LANG-041: a fix check --write makes is advised as check --write, not --unsafe', () => {
  const text = '+++\n\n[shape type=ellipse x=0 y=0 w=60px h=60px style="border-radius: 8px": A]\n'
  const finding = readText(text).findings.find((f) => f.code === 'shape-border-radius')
  if (!finding) throw new Error('no finding')
  const line = said('deck.koma', finding)
  expect(line).toContain('check --write does it')
  expect(line).not.toContain('--unsafe')
})
