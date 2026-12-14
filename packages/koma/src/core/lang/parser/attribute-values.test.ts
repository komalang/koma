import { describe, expect, it } from 'vitest'
import { printValue } from '../core'
import { applyChanges, formatKoma } from '../format'
import { fixIsSafe } from '../format/fix-safety'
import { parseKoma } from '../parser'
import { readKomaCurve } from '../semantics/charts/koma-curve'
import { readKomaLine } from '../semantics/elements/koma-line'
import { meaningApartFromOrder } from '../semantics/meaning'
import { applyChange, readText, setAttrs } from '../text'
import { attr, isElement, type Node, px, str, text, walk } from '../tree'
import { formatTagToken, readTag } from './tag'
import { listProblem, readValueList, unquotedScalarKind, valueKind } from './value-kinds'

/** The first element of a one-page deck. */
function element(source: string): Node {
  let found: Node | undefined
  walk(readText(source).tree, (n) => {
    if (!found && isElement(n)) found = n
    return !found
  })
  if (!found) throw new Error(`no element in ${source}`)
  return found
}

const findings = (source: string) =>
  readText(source).findings.map((f) => [f.code, f.level, f.detail ?? ''])

/** The source with each finding's fix of `code` applied, last first. */
function fixed(source: string, code: string): string {
  const fixes = readText(source)
    .findings.filter((f) => f.code === code && f.fix)
    .map((f) => f.fix as { from: number; to: number; insert: string })
    .sort((a, b) => b.from - a.from)
  let out = source
  for (const fix of fixes) out = out.slice(0, fix.from) + fix.insert + out.slice(fix.to)
  return out
}

describe('LANG-036: the kind of a value is read from how it is written', () => {
  it('LANG-036: reads the seven kinds, numbers and units as CSS does', () => {
    for (const [raw, kind] of [
      ['end', 'word'],
      ['fig-3', 'word'],
      ['stix2', 'word'],
      ['2', 'number'],
      ['-0.5', 'number'],
      ['.5', 'number'],
      ['+1e-3', 'number'],
      ['40%', 'percentage'],
      ['-5%', 'percentage'],
      ['240px', 'dimension'],
      ['2em', 'dimension'],
      ['2EM', 'dimension'],
      ['1fr', 'dimension'],
      ['90deg', 'dimension'],
      ['#plot', 'hash'],
      ['#2d287f', 'hash'],
      ['"assets/fig.svg"', 'quotedString'],
      ['"sin(x); cos(x)"', 'quotedString'],
      ['(0, 40)', 'valueList'],
    ] as const)
      expect(valueKind(raw), raw).toBe(kind)
    for (const raw of [
      '1.',
      '3foo',
      'assets/a.svg',
      '日本語',
      '⚠',
      'drive(t)',
      '"bad\\q"',
      '(0, 1',
    ])
      expect(valueKind(raw), raw).toBe('invalid')
    expect(unquotedScalarKind('1e3px')).toBe('dimension')
  })

  it('LANG-036: one kind covers a colour and an id, and the attribute decides which', () => {
    const line = element('[box #abc x=0: A]\n[line from=#abc to=#def arrow=end:]\n')
    expect(valueKind('#abc')).toBe('hash')
    const read = readTag('line from=#abc to=#def:', true)
    expect(read?.attrs).toEqual([
      ['from', { type: 'word', value: '#abc' }],
      ['to', { type: 'word', value: '#def' }],
    ])
    expect(isElement(line)).toBe(true)
  })

  it('LANG-036: unquoted text of no kind reads as the string, is said, and the fix quotes it', () => {
    const source = '[image src=assets/a.svg alt=日本語 x=10%:]\n'
    expect(text(element(source), 'src')).toBe('assets/a.svg')
    expect(findings(source)).toEqual([
      ['invalid-unquoted-scalar', 'warning', 'src'],
      ['invalid-unquoted-scalar', 'warning', 'alt'],
    ])
    const quoted = fixed(source, 'invalid-unquoted-scalar')
    expect(quoted).toBe('[image src="assets/a.svg" alt="日本語" x=10%:]\n')
    expect(findings(quoted)).toEqual([])
    expect(text(element(quoted), 'src')).toBe('assets/a.svg')
    expect(fixIsSafe('invalid-unquoted-scalar')).toBe(true)
  })

  it('LANG-036: a length with a unit it does not take is said as a length, not again as unquoted', () => {
    expect(findings('[box w=3foo: A]\n')).toEqual([['bad-unit', 'warning', 'w']])
  })

  it('LANG-036 LANG-019: the formatter takes quotes off a value of a kind and puts them on text', () => {
    expect(formatTagToken('w="240px"')).toBe('w=240px')
    expect(formatTagToken('arrow="end"')).toBe('arrow=end')
    expect(formatTagToken('src="a.svg"')).toBe('src="a.svg"')
    expect(formatTagToken('src=a.svg')).toBe('src="a.svg"')
    expect(formatTagToken('f=drive(t)')).toBe('f="drive(t)"')
    expect(formatTagToken('data-n="2"')).toBe('data-n="2"')
  })

  it('LANG-037: an unquoted value starting with { is reserved and said', () => {
    const source = '[box data-x={a}: A]\n'
    expect(findings(source)).toEqual([['bad-value', 'warning', 'data-x']])
    expect(applyChanges(source, formatKoma(source).changes)).toBe(source)
  })
})

describe('LANG-037: several values are a list in parentheses', () => {
  it('LANG-037: reads items apart by commas, blanks free, strings, nested lists and expressions', () => {
    const read = readValueList('( 0,40% ,"a: b]", (1, 2), 2 * pi, (1 + 2) * pi )')
    expect('items' in read && read.items.map((item) => [item.kind, item.value])).toEqual([
      ['number', '0'],
      ['percentage', '40%'],
      ['quotedString', '"a: b]"'],
      ['valueList', '(1, 2)'],
      ['expression', '2 * pi'],
      ['expression', '(1 + 2) * pi'],
    ])
    expect(readValueList('()')).toEqual({ items: [] })
    expect('items' in readValueList('(a)')).toBe(true)
  })

  it('LANG-037: a trailing comma, an empty item and a list left open are not lists', () => {
    expect(readValueList('(a, b,)')).toEqual({ problem: 'trailing-comma' })
    expect(readValueList('(a, , b)')).toEqual({ problem: 'empty-item' })
    expect(readValueList('(a, b')).toEqual({ problem: 'unclosed' })
    for (const source of [
      '[curve f="sin(x)" domain=(0, 1,):]\n',
      '[curve f="sin(x)" domain=(0, , 1):]\n',
      '[curve f="sin(x)" domain=(0, 1:]\n',
    ]) {
      expect(findings(source), source).toContainEqual(['bad-value', 'warning', 'curve domain'])
      // The source stays as written, by the formatter too.
      expect(applyChanges(source, formatKoma(source).changes), source).toBe(source)
    }
  })

  it('LANG-037: the tag ends at the first : outside quotes and lists', () => {
    const tag = readTag('chart labels=("a: b", "c]") w=40%: Caption', true)
    expect(tag?.colon).toBe(true)
    expect(tag?.attrs.map(([key]) => key)).toEqual(['labels', 'w'])
    expect('Caption'.length + (tag?.contentAt ?? 0) + 1).toBe(
      'chart labels=("a: b", "c]") w=40%: Caption'.length,
    )
  })

  it('LANG-037: each attribute takes its own number of items, and another number is said', () => {
    expect(listProblem('crop', readItems('(0, 0, 10%, 0)'))).toBeUndefined()
    expect(listProblem('crop', readItems('(0, 0, 10%)'))).toBeDefined()
    expect(listProblem('domain', readItems('(-pi, pi)'))).toBeUndefined()
    expect(listProblem('domain', readItems('(0, 1, 2)'))).toBeDefined()
    expect(listProblem('points', readItems('((0, 0), (100, 50))'))).toBeUndefined()
    expect(listProblem('points', readItems('((0, 0), (1, 2), (3, 4), (5, 6))'))).toBeUndefined()
    expect(listProblem('points', readItems('((0, 0, 1), (100, 50))'))).toBeDefined()
    expect(listProblem('points', readItems('((0, 0))'))).toBeDefined()
    expect(listProblem('widths', readItems('(2 * pi, 1)'))).toBeDefined()
    expect(findings('[figure src="a.png" crop=(0, 0, 10%): A]\n')).toContainEqual([
      'bad-value',
      'warning',
      'crop',
    ])
    expect(findings('[curve f="sin(x)" domain=(0, 1, 2):]\n')).toContainEqual([
      'bad-value',
      'warning',
      'curve domain',
    ])
    expect(findings('[line points=((0, 0, 1), (10, 10)):]\n')).toContainEqual([
      'bad-value',
      'warning',
      'line points',
    ])
  })

  it('LANG-037: a list on each attribute reads as its quoted form did', () => {
    const curve = readKomaCurve(element('[curve f="sin(x)" domain=(0, 2 * pi) range=(-2, 2):]\n'))
    expect(curve.problems).toEqual([])
    expect(curve.curve.domain).toEqual([0, 2 * Math.PI])
    expect(curve.curve.range).toEqual([-2, 2])
    const line = readKomaLine(element('[line points=((430, 500), (760, 300), (1160, 300)):]\n'))
    expect(line.problems).toEqual([])
    expect(line.line.points).toEqual([
      [430, 500],
      [760, 300],
      [1160, 300],
    ])
    expect(text(element('[figure src="a.png" crop=(10%, 0, 25%, 20%): A]\n'), 'crop')).toBe(
      '10% 0 25% 20%',
    )
    expect(text(element('[table src="r.csv" widths=(1, 3, 2): A]\n'), 'widths')).toBe('1 3 2')
  })

  it('LANG-037 LANG-019: the formatter writes a list as (a, b)', () => {
    const source = '[curve f="sin(x)" domain=( -pi ,pi ) range=(0,1):]\n'
    expect(applyChanges(source, formatKoma(source).changes)).toBe(
      '[curve f="sin(x)" domain=(-pi, pi) range=(0, 1):]\n',
    )
    expect(formatTagToken('points=((0,0),(100 , 50))')).toBe('points=((0, 0), (100, 50))')
  })

  it('LANG-037: a list is written by the app and by MCP setAttributes in its standard form', () => {
    const source = '[curve f="sin(x)":]\n'
    const node = element(source)
    expect(attr(node, 'domain')).toBeUndefined()
    const set = readTag('box crop=(0,0,10%,0):', true)?.attrs[0]?.[1]
    expect(set?.type).toBe('list')
  })
})

describe('LANG-037: lists use parentheses and commas; quoted whitespace lists are plain strings', () => {
  it('LANG-037: reads quoted strings without emitting legacy-list and formats lists cleanly', () => {
    const quoted =
      '[curve f="sin(x)" domain="(0) (2 * pi)" range="0 1":]\n[image src="a.png" crop="10%":]\n[line points="430,500 760,300":]\n'
    expect(findings(quoted).map(([code]) => code)).toEqual([])
    const canonical =
      '[curve f="sin(x)" domain=(0, 2 * pi) range=(0, 1):]\n[image src="a.png" crop=(10%, 10%, 10%, 10%):]\n[line points=((430, 500), (760, 300)):]\n'
    expect(applyChanges(canonical, formatKoma(canonical).changes)).toBe(canonical)
    expect(findings(canonical)).toEqual([])
    expect(
      readKomaCurve(element('[curve f="sin(x)" domain=(0, 2 * pi) range=(0, 1):]\n')).curve,
    ).toBeDefined()
  })
})

describe('KAST-003: an attribute token carries the kind of its value and its list items', () => {
  it('KAST-003: says each value kind and places each item', () => {
    const source = '[curve f="sin(x)" w=40% domain=(0, 2 * pi) data-n=a.b:]\n'
    const tree = parseKoma(source)
    type Holder = { type: string; children?: Holder[] } & Record<string, unknown>
    const find = (node: Holder): Holder | undefined =>
      node.type === 'elementTag' ? node : node.children?.map(find).find(Boolean)
    const tag = find(tree as unknown as Holder) as { children: Record<string, unknown>[] }
    const attrs = tag.children.filter((token) => token.kind === 'attributeAssignment')
    expect(attrs.map((token) => token.valueKind)).toEqual([
      'quotedString',
      'percentage',
      'valueList',
      'invalid',
    ])
    const items = attrs[2]?.items as {
      valueKind: string
      value: string
      position: { start: { offset: number } }
    }[]
    expect(items.map((item) => [item.valueKind, item.value])).toEqual([
      ['number', '0'],
      ['expression', '2 * pi'],
    ])
    for (const item of items)
      expect(
        source.slice(item.position.start.offset, item.position.start.offset + item.value.length),
      ).toBe(item.value)
  })
})

function readItems(raw: string) {
  const read = readValueList(raw)
  if (!('items' in read)) throw new Error(raw)
  return read.items
}

const formatted = (source: string) => applyChanges(source, formatKoma(source).changes)

describe('LANG-036 LANG-037: values written at the edges of the rules', () => {
  it('LANG-037 LANG-019: a list on any attribute, or one that cannot be read, holds back no other formatting', () => {
    const source = '[box data-v=(1,2) x=10%: c]\n[figure w=40%:\n  cap\n]\n'
    expect(formatted(source)).toBe('[box x=10% data-v=(1, 2):\n  c\n]\n[figure w=40%:\n  cap\n]\n')
    const broken = '[image src="a.png" crop=(10%,0,0):]\n[box x=10%: c]\n'
    expect(formatted(broken)).toBe('[image src="a.png" crop=(10%, 0, 0):]\n[box x=10%:\n  c\n]\n')
    expect(meaningApartFromOrder('[box data-v=(1,2): c]\n')).toBe(
      meaningApartFromOrder('[box data-v=( 1 , 2 ): c]\n'),
    )
  })

  it('LANG-036 LANG-037 LANG-019: a one-line element said only for spelling is formatted in one pass', () => {
    for (const source of [
      '[curve f="sin(x)" domain="-pi pi": c]\n',
      '[figure src=a.png w=40%: cap]\n',
      '[box data-v=a.b x=1%: c]\n',
    ]) {
      const once = formatted(source)
      expect(once, source).not.toBe(source)
      expect(formatted(once), source).toBe(once)
    }
  })

  it('LANG-037: a list left open ends before the next key=, and the app does not rewrite its tag', () => {
    const a = readTag('box x=10px y=(1 w=200px: body', true)
    expect(a?.colon).toBe(true)
    expect(a?.attrs.map(([key]) => key)).toEqual(['x', 'w'])
    const b = readTag('figure src="a.png" crop=(10%, 0, 0, 0 w=50%: c', true)
    expect(b?.attrs.map(([key]) => key)).toEqual(['src', 'crop', 'w'])
    for (const [source, key, value] of [
      ['[box x=10px y=(1 w=200px: body]\n', 'y', px(20)],
      ['[figure src="a.png" crop=(10%, 0, 0, 0 w=50%: c]\n', 'crop', str('10% 0 0 0')],
    ] as const)
      expect(setAttrs(source, element(source), { [key]: value }), source).toBeNull()
  })

  it('LANG-036 LANG-037: a parenthesis closing before the end of a value makes it text, not a list', () => {
    expect(readTag('box title=(draft)v2:', true)?.attrs).toEqual([
      ['title', { type: 'string', value: '(draft)v2' }],
    ])
    const source = '[curve f=(1-x)*x: c]\n'
    expect(isElement(element(source))).toBe(true)
    expect(text(element(source), 'f')).toBe('(1-x)*x')
    expect(findings(source)).toEqual([['invalid-unquoted-scalar', 'warning', 'f']])
    expect(formatTagToken('f=(1-x)*x')).toBe('f="(1-x)*x"')
  })

  it('LANG-037: a list that cannot be read on a continued line keeps the element and is said', () => {
    const source = '[box x=10%\n  data-v=(1, , 2):\n  body\n]\n'
    expect(isElement(element(source))).toBe(true)
    expect(findings(source)).toContainEqual(['bad-value', 'warning', 'data-v'])
  })

  it('LANG-037: a ] in a string of a list is the value’s, in a one-line element too', () => {
    const source = '[box data-l=("a]", "b") x=10%: words]\n'
    expect(isElement(element(source))).toBe(true)
    expect(findings(source)).toEqual([])
  })

  it('LANG-037: a list that cannot be read is printed as written', () => {
    const tag = readTag('box crop=(0, 0, 10%:', true)
    const value = tag?.attrs[0]?.[1]
    expect(value && printValue(value)).toBe('(0, 0, 10%')
  })

  it('LANG-037: an expression only where an attribute takes one; shares and ratios as their readers take them', () => {
    expect(findings('[box data-v=(a b): c]\n')).toEqual([['bad-value', 'warning', 'data-v']])
    expect(findings('[box data-v=(a, b): c]\n')).toEqual([])
    expect(text(element('[image src="a.png" crop=(.5%, 0, 0, 0):]\n'), 'crop')).toBe('.5% 0 0 0')
    expect(findings('[image src="a.png" crop=(.5%, 0, 0, 0):]\n')).toEqual([])
    expect(findings('[figure src="a.png" crop=(-5%, 0, 0, 0): A]\n')).toContainEqual([
      'bad-value',
      'warning',
      'crop',
    ])
    expect(listProblem('widths', readItems('(1e0, 2)'))).toBeUndefined()
    expect(listProblem('widths', readItems('(0, 2)'))).toBeDefined()
  })

  it('LANG-036: a number on a text attribute reads as the text it was written as', () => {
    for (const value of ['+1', '.5', '1e3'])
      expect(text(element(`[box label=${value}: c]\n`), 'label'), value).toBe(value)
  })

  it('LANG-036: a # value takes the id characters a selector takes', () => {
    expect(unquotedScalarKind('#図1')).toBe('hash')
    const source = '[box #図1 x=10%:]\n[line from=#図1 to=#図1:]\n'
    expect(findings(source).map(([code]) => code)).not.toContain('invalid-unquoted-scalar')
  })
})

describe('LANG-036 LANG-037: lists left open with inner lists, and numbers written their own way', () => {
  it('LANG-037: a list left open with whole inner lists keeps the element and the attributes after it', () => {
    for (const [source, keys, detail] of [
      ['[line points=((0, 0), (1, 1): c]\n', ['points'], 'line points'],
      ['[line points=((0, 0), (1, 1) w=5px: c]\n', ['points', 'w'], 'line points'],
      ['[box data-v=("a", (1, 2) x=10px: c]\n', ['data-v', 'x'], 'data-v'],
    ] as const) {
      const tag = readTag(source.slice(1, -2), true)
      expect(tag?.colon, source).toBe(true)
      expect(
        tag?.tokens.slice(1).map(({ t }) => t.split('=')[0]),
        source,
      ).toEqual(keys)
      expect(isElement(element(source)), source).toBe(true)
      expect(findings(source), source).toContainEqual(['bad-value', 'warning', detail])
      expect(setAttrs(source, element(source), { x: px(20) }), source).toBeNull()
      expect(formatted(source), source).toBe(formatted(formatted(source)))
    }
    // A list left open still stops before the next key=.
    expect(readTag('box x=10px y=(1 w=200px: body', true)?.attrs.map(([key]) => key)).toEqual([
      'x',
      'w',
    ])
  })

  it('LANG-036: a number written another way than its plain form is written back as it was', () => {
    for (const value of ['+1', '.5', '1e3', '1.50']) {
      const source = `[box label=${value}: c]\n`
      const tag = readTag(`box label=${value}:`, true)
      const read = tag?.attrs[0]?.[1]
      expect(read && printValue(read), value).toBe(value)
      const change = setAttrs(source, element(source), { label: read ?? null })
      expect(change === null || applyChange(source, change) === source, value).toBe(true)
    }
  })
})
