import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { loaded } from '../../../../../../tests/unit/time-limit'
import { payloadMargins } from '../ast/payload'
import { applyChanges, formatKoma } from '../format'
import { scanLines } from '../parser/lines'
import { readText } from '../text'
import type { Child } from '../tree'

const format = (source: string, range?: { from: number; to: number }) =>
  applyChanges(source, formatKoma(source, range).changes)
const meaning = (source: string) => {
  const parsed = readText(source)
  const strip = (child: Child): unknown =>
    typeof child === 'string'
      ? child
      : {
          head: child.head,
          attrs: child.attrs,
          children: child.children.map(strip),
        }
  return {
    tree: strip(parsed.tree),
    findings: parsed.findings.map(({ code }) => code),
    settings: parsed.settings,
  }
}
const input =
  '[title: 短い一行]\n[main:\n**試す:** 同じ基準で比較する。\n\n[col weight=2:\n主な結果\n\n信号を保持する。\n]\n]\n'
const expected =
  '[title: 短い一行]\n[main:\n  **試す:** 同じ基準で比較する。\n\n  [col weight=2:\n    主な結果\n\n    信号を保持する。\n  ]\n]\n'

describe('LANG-019: multiline body indentation', () => {
  for (const ending of ['\n', '\r\n'])
    for (const bom of ['', '\ufeff'])
      it(`aligns prose with child komas and retains one-line komas (${JSON.stringify({ ending, bom })})`, () => {
        const source = bom + input.replaceAll('\n', ending)
        const out = format(source)
        expect(out).toBe(bom + expected.replaceAll('\n', ending))
        expect(meaning(out)).toEqual(meaning(source))
        expect(formatKoma(out).changes).toEqual([])
      })

  it('preserves nested lists, hard breaks, fences, math, comments and unknown content', () => {
    const source =
      '[main:\nText with a hard break  \nNext line\n\n  - parent\n    - child\n      - grandchild\n  - sibling\n\n```python\n    print("[box: literal]")\n      keep()\n```\n\n$$\n  x + y\n$$\n\n[TODO  ]\n; a comment  \n]\n"""\n  Private [box: literal]\n"""\n'
    const out = format(source)
    expect(out).toContain('  Text with a hard break  \n  Next line')
    expect(out).toContain('  - parent\n    - child\n      - grandchild\n  - sibling')
    expect(out).toContain('  ```python\n    print("[box: literal]")\n      keep()\n  ```')
    expect(out).toContain('  $$\n  x + y\n  $$')
    expect(out).toContain('[TODO  ]')
    expect(out).toContain('  ; a comment  ')
    expect(out).toContain('"""\n  Private [box: literal]\n"""')
    expect(meaning(out)).toEqual(meaning(source))
    expect(formatKoma(out).changes).toEqual([])
  })

  it('keeps deep horizontal rules and tabs as the same Markdown after removing structural margins', () => {
    const source = '[main:\n[box:\nBefore\n  ***\nAfter\n  \n]\n\tTabbed source  \n]\n'
    const out = format(source)
    expect(out).toContain('    Before\n    ***\n    After\n  \n')
    expect(out).toContain('  \tTabbed source  \n')
    expect(meaning(out)).toEqual(meaning(source))
    expect(formatKoma(out).changes).toEqual([])
  })

  it('formats selected closed komas only, and leaves unfinished source intact', () => {
    const source = '[box:\nFirst\n]\n[main:\nSecond\n]\n'
    const at = source.indexOf('Second')
    expect(format(source, { from: at, to: at })).toBe('[box:\nFirst\n]\n[main:\n  Second\n]\n')
    const unfinished = '[main:\n[box:\nKept\n]\n'
    expect(format(unfinished)).toBe(unfinished)
  })
})

// Hundreds of generated cases: 2.4 s quiet; the limit is 4× that, times the load (`loaded`).
it('LANG-019: structured Markdown at varying depths preserves meaning, opaque bytes and idempotence', {
  timeout: loaded(9600),
}, () => {
  const fragments = [
    'Paragraph  \nNext',
    '- parent\n  - child\n- sibling',
    '> quote\n> continued',
    '| A | B |\n| --- | --- |\n| one | two |',
    '***',
    'Heading\n---',
    '    authored indentation',
    '`code` and $x_i$',
    ' [box: literal]',
    '[TODO  ]',
    '\tTabbed content',
    '```text\n  code\n[box: literal]\n```',
    '$$\n  x + y\n$$',
  ]
  fc.assert(
    fc.property(
      fc.array(fc.constantFrom(...fragments), { minLength: 1, maxLength: 5 }),
      fc.integer({ min: 1, max: 5 }),
      fc.constantFrom('\n', '\r\n'),
      fc.boolean(),
      (picked, depth, ending, bom) => {
        // At column zero `---` after content is a settings marker said on its own (LANG-020).
        // Indent a line of dashes so that it stays text of the current element.
        const body = picked.join('\n\n').replace(/^---$/gm, '  ---')
        const source =
          (bom ? '\ufeff' : '') +
          (
            '[title: Keep]\n' +
            '[box:\n'.repeat(depth) +
            body +
            '\n' +
            ']\n'.repeat(depth) +
            '\n"""\n Private notes  \n"""\n'
          ).replaceAll('\n', ending)
        const out = format(source)
        expect(meaning(out)).toEqual(meaning(source))
        const opaque = (text: string) => {
          const { lines } = scanLines(text)
          const margins = payloadMargins(lines)
          return lines
            .filter((line) => line.kind === 'fenced' || line.kind === 'notes' || !line.text.trim())
            .map((line) => line.text.slice(margins.get(line.from) ?? 0))
        }
        expect(opaque(out)).toEqual(opaque(source))
        expect(formatKoma(out).changes).toEqual([])
      },
    ),
    { numRuns: 1000 },
  )
})

it('LANG-019: keeps an indented literal that would otherwise become a child koma', () => {
  const source = '[main:\n [box: Literal text, not a child]\n]\n'
  expect(format(source)).toBe(source)
  expect(meaning(format(source))).toEqual(meaning(source))
})
