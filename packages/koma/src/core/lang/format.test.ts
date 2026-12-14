import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { loaded } from '../../../../../tests/unit/time-limit'
import { applyChanges, formatKoma } from './format'
import { orderTagWords } from './parser/attribute-order'
import { scanLines } from './parser/lines'
import { readTag } from './parser/tag'
import { meaningApartFromOrder } from './semantics/meaning'
import { applyChange, readText, setAttrs } from './text'
import { type Child, type Node, pct, walk } from './tree'

const format = (src: string, range?: { from: number; to: number }) =>
  applyChanges(src, formatKoma(src, range).changes)

/** The tree without where things were written, which formatting may move. */
const meaning = (src: string) => {
  const { tree, findings, settings } = readText(src)
  const strip = (c: Child): Child =>
    typeof c === 'string' ? c : { head: c.head, attrs: c.attrs, children: c.children.map(strip) }
  return {
    tree: strip(tree),
    findings: findings.map((f) => f.code),
    settings,
  }
}

/** Lines that are not structure: text, comments, code, math and blank lines. */
const contentLines = (src: string) =>
  scanLines(src)
    .lines.filter((l) => ['text', 'comment', 'fenced'].includes(l.kind) && l.text.trim() !== '')
    .map((l) => l.text)

const MESSY = [
  '',
  '===  ',
  'title:   Talk  ',
  'size: 16:9\t',
  '===',
  '+++',
  '+++   ',
  '---   intro   #cmp\t.wide   layout=cols  ',
  '--- "two  words" title="a  b"',
  '[title Koma]',
  '[title:Koma]',
  '[title   :   Koma  ]  ',
  '[ box#memo.note   x=62\ty=80 :  Edit **either**  side ]',
  '[box x=1 w="a b": content]',
  '[box w="a b" : content]',
  '[col1   grow=3:]',
  '[col1 grow=3 :]',
  '[title x=5 を代入]',
  '[title free]',
  '[col1   grow=3   ',
  '[box   x=1  ',
  ']   ',
  ']',
  '- a list item  ',
  'Text with two trailing spaces  ',
  '; a  comment  ',
  '```',
  '[box   x=1   y=2: inside a fence]',
  '$$',
  '  \\int  x  ',
  '[TODO]',
  '[注意 ここは重要]',
  '[0, 1)',
  '[[wiki  link]]',
  '\\[box x=1: escaped]',
  '[a',
]

const research =
  '===\ntitle: Spin echoes\nlang: en\n===\n\n+++\n\n[label: Background]\n[title: Why *echoes*]\nPlain text goes to the body:\n\n- one\n- two\n\n[box #n1 .tint x=60 y=70 w=30: A free note with $x^2$]\n"""\nNot drawn.\n"""\n\n+++\n---\nlayout: cols\n---\n[title: Two columns]\n[col1 grow=2:\n  ## Left\n  ![a figure](fig.png)\n]\n[col2: Right]\n\n+++\n---\nlayout: cover\n---\n[title x=10 y=40 w=80 h=20: Thanks]\n[subtitle: Questions]\n'

describe('formatKoma', () => {
  for (const ending of ['\n', '\r\n'])
    for (const bom of ['', '\ufeff'])
      for (const opening of [
        '+++\n',
        '===\ntitle: Keep\n===\n',
        '===\ncss: |\n  /* keep */\n===\n',
      ])
        it(`LANG-014, LANG-019: preserves the file BOM and leading blank lines before a boundary (${JSON.stringify({ ending, bom, opening })})`, () => {
          const body = [opening, '; keep  ', '[title: Keep]', '']
            .join('\n')
            .replaceAll('\n', ending)
          const source = bom + ending + ending + body
          const out = format(source)
          expect(out).toBe(source)
          expect(meaning(out)).toEqual(meaning(source))
          expect(formatKoma(out).changes).toEqual([])
        })

  it('LANG-014, LANG-019: preserves a BOM before comments and the extra blank lines an author wrote', () => {
    const source = '﻿// keep  \r\n\r\n\r\n+++\r\n\r\n[title: Keep]\r\n'
    expect(format(source)).toBe(source)
    expect(formatKoma(format(source)).changes).toEqual([])
  })

  it('LANG-019: writes one-line komas with `:`, tags one space apart, preserving settings and page marker whitespace', () => {
    const messy =
      '===\ntitle: Talk   \n===\n+++\n---\nlayout: cover   \nid: a\n---\n[title   x=5%  :Koma]\n[box #m .tint   x=62  y=80   :   Edit **either**  side  ]\n[col1    grow=3:\n- fast\n]\n; a  note\n'
    const out = format(messy)
    expect(out).toBe(
      '===\ntitle: Talk   \n===\n\n+++\n\n---\nlayout: cover   \nid: a\n---\n\n[title x=5%:\n  Koma\n]\n[box #m .tint x=62 y=80:\n    Edit **either**  side  \n]\n[col1 grow=3:\n  - fast\n]\n; a  note\n',
    )
    expect(meaning(out)).toEqual(meaning(messy))
    expect(formatKoma(out).changes).toEqual([])
  })

  it('LANG-005, LANG-019: a known name written without its colon stays text and is not repaired', () => {
    const source = '+++\n\n[title   Koma]\n'
    expect(format(source)).toBe(source)
  })

  it("LANG-002, LANG-019: the deck's settings and delimiter whitespace keep their exact form", () => {
    const source = '===  \ntitle: Talk  \n===\t\n[title:One]\n'
    const out = format(source)
    expect(out).toBe('===  \ntitle: Talk  \n===\t\n\n[title: One]\n')
    expect(meaning(out)).toEqual(meaning(source))
    expect(formatKoma(out).changes).toEqual([])
  })

  it('LANG-019: leaves text, comments, code, math and bracket lines that read as text, and reports those', () => {
    const src =
      '+++\n\n[title  ]\n[box   x=1:\nnever closed\n```\n[box   x=1:  a]\n```\n$$\n  x  \n$$\n'
    const { changes, skipped } = formatKoma(src)
    expect(changes).toEqual([])
    expect(skipped.map((f) => `${f.code}@${f.line}`)).toEqual([
      'name-without-colon@3',
      'unclosed-element@4',
    ])
    expect(formatKoma('+++\n\n```\n[box  x=1: a]\n').skipped.map((f) => f.code)).toEqual([
      'unclosed-fence',
    ])
  })

  it('LANG-019: a selection formats the whole komas it touches, and nothing else', () => {
    const src = '+++\n\n[title   A]\n[col1   grow=3  :\ntext\n[box   x=1:  b]\n]  \n[title   B]\n'
    const at = src.indexOf('text')
    expect(format(src, { from: at, to: at })).toBe(
      '+++\n\n[title   A]\n[col1 grow=3:\n  text\n  [box x=1:  b]\n]\n[title   B]\n',
    )
  })

  it.each([
    ['[col1   grow=3   ', '[box   x=1  '],
    ['[col   weight=3:', '[box   x=1px:'],
    ['[box   w=96px:', '[col   weight=2:'],
  ])('LANG-019: preserves unfinished %s around selected complete children', (outer, inner) => {
    // The first case shrinks seed 1219742164, path 916:8:10:16:15 from the property below.
    for (const newline of ['\n', '\r\n']) {
      const source = [outer, inner, inner, ']   ', ']   '].join(newline)
      const at = source.indexOf(inner, outer.length + 1)
      for (const range of [undefined, { from: at, to: at }]) {
        const result = formatKoma(source, range)
        const out = applyChanges(source, result.changes)
        expect(out).toBe(source)
        expect(meaning(out)).toEqual(meaning(source))
        expect(formatKoma(out, range).changes).toEqual([])
      }
      expect(formatKoma(source).skipped.map((finding) => finding.code)).toContain(
        'unclosed-element',
      )
    }
  })

  it('LANG-019: unfinished-page protection stops at the explicit page boundary', () => {
    const unfinished = [
      '[box   w=96px:',
      '[col   weight=2:',
      '  - list  ',
      '```text',
      '[box   x=4px: code]',
      '```',
      '$$',
      '  x  ',
      '$$',
      ']   ',
      '[TODO  ]',
      '"""',
      '  script  ',
      '"""',
    ].join('\n')
    const complete = '[box   w=96px:\n[col   weight=2:\ntext\n]   \n]   '
    const source = `${unfinished}
+++   

${complete}`
    const out = format(source)
    expect(out).toBe(
      `${unfinished}

+++   

[box w=96px:
  [col weight=2:
    text
  ]
]`,
    )
    expect(meaning(out)).toEqual(meaning(source))
    expect(out.slice(0, unfinished.length)).toBe(unfinished)
    expect(formatKoma(out).changes).toEqual([])
  })

  // Hundreds of generated cases: 2.8 s quiet; the limit is 4× that, times the load (`loaded`).
  it('LANG-019: on any text, formatting keeps meaning and payload spelling apart from added structural margins, and is idempotent', {
    timeout: loaded(11100),
  }, () => {
    fc.assert(
      fc.property(fc.array(fc.constantFrom(...MESSY), { maxLength: 30 }), (picked) => {
        const src = picked.join('\n')
        const out = format(src)
        expect(meaning(out)).toEqual(meaning(src))
        const before = contentLines(src),
          after = contentLines(out)
        const inline = scanLines(src).lines.flatMap((line) =>
          line.kind === 'one' ? [src.slice(line.content.from, line.content.to)] : [],
        )
        let index = 0
        for (const line of before) {
          while (index < after.length && !after[index]?.endsWith(line)) {
            const extra = after[index++] ?? ''
            expect(
              inline.some(
                (value) =>
                  value !== '' &&
                  extra.endsWith(value) &&
                  /^ *$/.test(extra.slice(0, extra.length - value.length)),
              ),
            ).toBe(true)
          }
          const written = after[index++] ?? ''
          expect(written.endsWith(line)).toBe(true)
          expect(written.slice(0, written.length - line.length)).toMatch(/^ *$/)
        }
        for (const extra of after.slice(index))
          expect(
            inline.some(
              (value) =>
                value !== '' &&
                extra.endsWith(value) &&
                /^ *$/.test(extra.slice(0, extra.length - value.length)),
            ),
          ).toBe(true)
        expect(formatKoma(out).changes).toEqual([])
      }),
      { numRuns: 3000 },
    )
  })

  it('LANG-019: the samples are already in the standard form', () => {
    const normalized = format(research)
    expect(formatKoma(normalized).changes).toEqual([])
    expect(meaning(normalized)).toEqual(meaning(research))
  })

  it('LANG-005, LANG-019: a move writes its tag as the formatter does, and formats to the same meaning', () => {
    fc.assert(
      fc.property(
        fc.constantFrom(...MESSY.filter((l) => l.startsWith('['))),
        fc.integer({ min: 0, max: 1000 }),
        (line, n) => {
          const src = format(`+++

${line}\n]\n`)
          let box: Node | undefined
          walk(readText(src).tree, (k) => {
            if (!box && k.src && k.src.form !== undefined && k.src.head.from > 3) box = k
            return undefined
          })
          if (!box) return
          const change = setAttrs(src, box, { x: pct(n / 10), y: pct(5) })
          if (!change) return
          const moved = applyChange(src, change)
          // A move rewrites only the tag; its words are already as the formatter writes them.
          // A one-line box that now has attributes is opened onto its own lines only when the
          // whole text is formatted (LANG-019), and that keeps its meaning.
          const formatted = format(moved)
          expect(meaningApartFromOrder(formatted)).toEqual(meaningApartFromOrder(moved))
          // A move keeps the written order; an explicit format puts its words in FMT-009's.
          const tag = moved.slice(change.from, change.from + change.insert.length)
          const words = readTag(tag, false)?.tokens.map((token) => token.t) ?? []
          expect(formatted).toContain(orderTagWords(words).join(' '))
        },
      ),
      { numRuns: 500 },
    )
  })
})

describe('LANG-019: empty elements and attributed tags', () => {
  it('ends an empty element with :] and no space, attributed or not', () => {
    expect(format('[image src="a.png" x=5%: ]\n')).toBe('[image x=5% src="a.png":]\n')
    expect(format('[title: ]\n')).toBe('[title:]\n')
    expect(format('[line x1=0 y1=0 x2=10% y2=10% arrow=end:  ]\n')).toBe(
      '[line x1=0 y1=0 x2=10% y2=10% arrow=end:]\n',
    )
  })

  it('opens an attributed element on its own line, its one-line content indented below', () => {
    expect(format('[callout marker="⚠" x=5%: Mind the gap.]\n')).toBe(
      '[callout x=5% marker="⚠":\n  Mind the gap.\n]\n',
    )
    expect(format('[table src="b.csv": A caption]\n')).toBe('[table src="b.csv":\n  A caption\n]\n')
  })

  it('keeps an element on one line when its tag has no key=value, #id and classes included', () => {
    for (const line of [
      '[title: Hello]\n',
      '[box .tint: One line]\n',
      '[callout #c .card: Note]\n',
    ])
      expect(format(line)).toBe(line)
  })

  it('indents a nested attributed element one level deeper than its parent', () => {
    expect(format('[main:\n  [box x=5% w=40%: Inside]\n  [image src="b.png":  ]\n]\n')).toBe(
      '[main:\n  [box x=5% w=40%:\n    Inside\n  ]\n  [image src="b.png":]\n]\n',
    )
  })

  it('reads the old forms as the new ones and formats them into the new form once', () => {
    const old = '[image src="a.png": ]\n[box x=10%: Text]\n[title: ]\n'
    const once = format(old)
    expect(once).toBe('[image src="a.png":]\n[box x=10%:\n  Text\n]\n[title:]\n')
    expect(meaning(once)).toEqual(meaning(old))
    expect(format(once)).toBe(once)
  })
})

describe('LANG-019: blank lines around notes blocks', () => {
  it('puts one empty line before the opening """ and after the closing one, nothing inside', () => {
    const src = '[title: A]\n"""\nSay this.\n"""\n[main: B]\n'
    const once = format(src)
    expect(once).toBe('[title: A]\n\n"""\nSay this.\n"""\n\n[main: B]\n')
    expect(meaning(once)).toEqual(meaning(src))
    expect(format(once)).toBe(once)
  })
  it('keeps CRLF and lone CR line endings, and is idempotent', () => {
    for (const eol of ['\r\n', '\r']) {
      const src = ['[title: A]', '"""', 'Say this.', '"""', '[main: B]', ''].join(eol)
      const once = format(src)
      expect(once).toBe(
        ['[title: A]', '', '"""', 'Say this.', '"""', '', '[main: B]', ''].join(eol),
      )
      expect(format(once)).toBe(once)
    }
  })
  it('keeps extra blank lines, adds none at the file start or end, and none inside', () => {
    const extra = '[title: A]\n\n\n"""\n\nSay this.\n\n"""\n\n\n[main: B]\n'
    expect(format(extra)).toBe(extra)
    expect(format('"""\nSay this.\n"""\n')).toBe('"""\nSay this.\n"""\n')
    expect(format('[title: A]\n"""\nSay this.\n"""')).toBe('[title: A]\n\n"""\nSay this.\n"""')
  })
  it('spaces notes next to page breaks, settings and other notes with one empty line', () => {
    const src =
      '[title: A]\n"""\nOne\n"""\n"""\nTwo\n"""\n+++\n---\nlayout: cover\n---\n"""\nThree\n"""\n'
    const once = format(src)
    expect(once).toBe(
      '[title: A]\n\n"""\nOne\n"""\n\n"""\nTwo\n"""\n\n+++\n\n---\nlayout: cover\n---\n\n"""\nThree\n"""\n',
    )
    expect(format(once)).toBe(once)
  })
  it('LANG-004 LANG-019: keeps authored whitespace around inline note directions', () => {
    for (const eol of ['\n', '\r\n']) {
      const source = [
        '[title: Notes]',
        '"""',
        '合図します。 [[図を指す]] 次に進みます。',
        '合図します。[[図を指す]]次に進みます。',
        'A  [[Pause]]\tB',
        '[[Point]] Start.',
        'Finish. [[Pause]]',
        '"""',
      ].join(eol)
      const expected = source.replace(`[title: Notes]${eol}`, `[title: Notes]${eol}${eol}`)
      expect(format(source)).toBe(expected)
      expect(format(expected)).toBe(expected)
    }
  })

  it('leaves an unclosed notes block alone', () => {
    const src = '[title: A]\n"""\nUnfinished\n+++\n\n[title: B]\n'
    expect(format(src)).toBe(src)
    expect(formatKoma(src).skipped.some((f) => f.code === 'unclosed-notes')).toBe(true)
  })
  it('a selection spaces only the notes it touches', () => {
    const src = '[title: A]\n"""\nOne\n"""\n\n+++\n\n[title: B]\n"""\nTwo\n"""\n'
    const at = src.indexOf('Two')
    expect(format(src, { from: at, to: at })).toBe(src)
    const open = src.lastIndexOf('"""\nTwo')
    expect(format(src, { from: open, to: src.length })).toBe(
      '[title: A]\n"""\nOne\n"""\n\n+++\n\n[title: B]\n\n"""\nTwo\n"""\n',
    )
  })
})

describe('LANG-019: display math on three lines', () => {
  const tidy = (src: string) => {
    const out = format(src)
    expect(meaning(out), src).toEqual(meaning(src))
    expect(formatKoma(out).changes, src).toEqual([])
    return out
  }

  it('writes a one-line $$ paragraph as $$, the formula as written and $$', () => {
    expect(tidy('+++\n\n$$ x^2 + y^2 $$\n')).toBe('+++\n\n$$\nx^2 + y^2\n$$\n')
    expect(tidy('+++\n\n$$x = \\frac{a}{b}$$\n')).toBe('+++\n\n$$\nx = \\frac{a}{b}\n$$\n')
    expect(tidy('+++\n\nBefore\n$$ a $$\nAfter\n')).toBe('+++\n\nBefore\n$$\na\n$$\nAfter\n')
  })

  it('leaves math already on three lines, inline math and an unclosed $$ as written', () => {
    for (const source of [
      '+++\n\n$$\nx^2\n$$\n',
      '+++\n\n$$\n  x  \n$$\n',
      '+++\n\nText with $x$ and $y$.\n',
      '+++\n\n$$ x\n',
      '+++\n\n$$\nx\n',
    ])
      expect(tidy(source), source).toBe(source)
  })

  it('puts the three lines at the margin of the element that holds them', () => {
    expect(tidy('+++\n\n[main:\n  $$ x $$\n]\n')).toBe('+++\n\n[main:\n  $$\n  x\n  $$\n]\n')
    expect(tidy('+++\n\n[main:\n[col:\n$$ x $$\n]\n]\n')).toBe(
      '+++\n\n[main:\n  [col:\n    $$\n    x\n    $$\n  ]\n]\n',
    )
    expect(tidy('+++\n\n[box x=10%: $$ x $$]\n')).toBe('+++\n\n[box x=10%:\n  $$\n  x\n  $$\n]\n')
    expect(tidy('+++\n\n[main: $$ x $$\nmore\n]\n')).toBe(
      '+++\n\n[main:\n  $$\n  x\n  $$\n  more\n]\n',
    )
  })

  it('keeps CRLF line endings', () => {
    expect(tidy('+++\r\n\r\n$$ x $$\r\nText\r\n')).toBe('+++\r\n\r\n$$\r\nx\r\n$$\r\nText\r\n')
  })
})

it('LANG-008: removed body tag stays unknown and is not rewritten to main', () => {
  const source = '\uFEFF+++\r\n\r\n[body #details: First]\r\n'
  const formatted = '\uFEFF+++\r\n\r\n[body #details: First]\r\n'
  const main = '\uFEFF+++\r\n\r\n[main #details: First]\r\n'
  expect(meaningApartFromOrder(source)).not.toBe(meaningApartFromOrder(main))
  expect(applyChanges(source, formatKoma(source).changes)).toBe(formatted)
})

it('LANG-004: removed r shorthand stays as unknown-attribute without rewriting payloads or setting language from lang', () => {
  const source = '\uFEFF+++\r\n\r\n[code r=15 custom=python:\r\n  r=12 # language=python\r\n]\r\n'
  expect(format(source)).toBe(source)
  expect(readText(source).findings.map((f) => f.code)).toEqual([
    'unknown-attribute',
    'unknown-attribute',
  ])
  const legacyLang = readText('[code lang=python: x=1]\n')
  expect(JSON.stringify(legacyLang.tree)).not.toContain('"language"')
})

it('LANG-002: removed kind setting is reported as unknown-setting without overriding type', () => {
  const source = '===\ntype: memo\nkind: document\nsize: A4\n===\n\n[box: Text]\n'
  const read = readText(source)
  expect(read.settings.type).toBe('memo')
  expect(readText('===\nkind: document\n===').settings.type).toBeUndefined()
  expect(read.findings).toEqual(
    expect.arrayContaining([
      expect.objectContaining({ level: 'warning', code: 'bad-value', detail: 'type: memo' }),
      expect.objectContaining({ level: 'warning', code: 'unknown-setting', detail: 'kind' }),
    ]),
  )
  expect(read.findings.some((finding) => finding.level === 'error')).toBe(false)
  expect(format(source)).toContain('type: memo\nkind: document')
})
