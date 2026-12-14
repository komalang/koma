import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import fc from 'fast-check'
import { expect, it } from 'vitest'
import { parseKoma } from '../parser'
import { scanLines } from '../parser/lines'
import { astScan } from './scan'

const same = (source: string) =>
  expect(astScan(source, parseKoma(source)), JSON.stringify(source)).toEqual(scanLines(source))

it('LANG-013: every tracked Koma document projects through the Koma AST to the exact scan', () => {
  const files = execFileSync('git', ['ls-files', '-z', '--', '*.koma'], { encoding: 'utf8' })
    .split('\0')
    .filter(Boolean)
  expect(files.length).toBeGreaterThan(50)
  for (const file of files) same(readFileSync(file, 'utf8'))
})

// Recovering and invalid input is where a partial projection used to fall back (LANG-006).
const RECOVERY = [
  '',
  '﻿',
  '\r',
  'a\rb\r',
  '[title: A]\r[main: B]\n[box: C]\r\n]\r\n',
  '===\rtitle: A\r===\r[title: CR only]\r',
  '+++\nlayout: "unfinished\n[main: Kept]\n',
  ':::\nbody { color: red; }\n+++\n\n[main: Text]\n',
  '+++\n===\ncss: |\n  .a{}\n===\n[title: Page CSS]\n',
  '[title: A]\n---\nlayout: cover\n---\n[main: Misplaced]\n',
  '---\nlayout: cover\n[title: Unclosed settings]\n+++\n\n[title: B]\n',
  '[main:\n  Unfinished\n+++\n\n[title: Next]\n',
  '[main:\n  ```\n  Missing fence\n]\n',
  '[main:\n  [box:\n    Missing\n]\n',
  'Loose root text\n\n[title: A]\n',
  '[title Koma]\n',
  '    [main: too deep]\n',
  '```\nopen fence at root\n',
  '$$\nx\n',
  '"""\nnote\n+++\n\n[title: B]\n',
  '[notes: not notes]\n',
  '"""  key=value\nnote\n"""\n',
  '+++ reserved\n\n=== x\n',
  ']\n[main]\n]\n',
  '[code language=js:\n  const x = "[main: text]"\n]\n',
  '[main: First\n  Second\n]\n',
  '[main:\n  First\n  Last] \t\n',
]

it('LANG-006 LANG-013: recovering, invalid and unusual line endings project exactly', () => {
  for (const fixture of RECOVERY)
    for (const newline of ['\n', '\r\n']) {
      same(fixture.replaceAll('\n', newline))
      same(`﻿${fixture.replaceAll('\n', newline)}`)
    }
})

const pieces = [
  '===',
  '---',
  '+++',
  '+++++ x',
  ':::',
  '"""',
  '""" a=1',
  '```',
  '~~~',
  '$$',
  ']',
  '[',
  '[main:',
  '[box #a .b x=5%:',
  '[title: T]',
  '[main]',
  '[title Koma]',
  '  [box: nested]',
  '  ]',
  '  ```',
  'title: A',
  'layout: "x',
  '- item',
  '  key: v',
  '; note',
  'text **b** $x$',
  '[^1]: foot',
  '',
  ' ',
  '\t',
  'body { color: red }',
  '[notes: not notes]',
  '😀é',
]

it('LANG-013 LANG-015: arbitrary line mixtures project through the Koma AST to the exact scan', () => {
  fc.assert(
    fc.property(
      fc.array(fc.constantFrom(...pieces), { maxLength: 24 }),
      fc.constantFrom('\n', '\r\n', '\r'),
      fc.boolean(),
      fc.boolean(),
      (parts, newline, bom, end) => {
        const source = `${bom ? '﻿' : ''}${parts.join(newline)}${end ? newline : ''}`
        expect(astScan(source, parseKoma(source))).toEqual(scanLines(source))
      },
    ),
    { numRuns: 2000 },
  )
})
