import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { loaded } from '../../../../../../tests/unit/time-limit'
import { applyChanges, formatKoma } from '../format'
import { meaningApartFromOrder } from '../semantics/meaning'
import { applyChange, readText, setAttrs } from '../text'
import { listValue, type Node, pct, px, str, walk, word } from '../tree'
import { ATTRIBUTE_ORDER, attributeRank, orderTagWords } from './attribute-order'
import { scanLines } from './lines'
import { ATTRIBUTE_ASSIGNMENT, formatTagToken, SELECTOR, SELECTOR_PART } from './tag'

const format = (src: string, range?: { from: number; to: number }) =>
  applyChanges(src, formatKoma(src, range).changes)

/**
 * What a text says apart from the order its tags' attributes are written in, worked out here
 * rather than with the formatter's own check: the tree without source positions, each node's
 * attributes by key (a key written twice keeps its order), the settings, and the diagnostics as a
 * multiset.
 */
/** What a text reads as, apart from attribute order and how a value is spelled (LANG-036, LANG-037). */
const said = (src: string) => meaningApartFromOrder(src)

/** Every tag's words, as the formatter may spell them, as a sorted list per tag. */
const tagWords = (src: string) =>
  scanLines(src).lines.flatMap((line) =>
    line.kind === 'open' || line.kind === 'one'
      ? [
          line.tag.tokens
            .flatMap(({ t }, i) => {
              const selector = i === 0 && SELECTOR.exec(t)
              if (!selector) return [formatTagToken(t)]
              const [, name, id, classes = ''] = selector
              return [name, id, ...(classes.match(/\.[^.]+/gu) ?? [])].filter(Boolean)
            })
            .sort()
            .join(' '),
        ]
      : [],
  )

const tagOf = (src: string) => src.split('\n').find((line) => line.trimStart().startsWith('['))

describe('FMT-009: an explicit format orders the attributes of a tag', () => {
  it('FMT-009: name, #id and classes, then x y w h r z, then known attributes, then the rest as written', () => {
    const src =
      '+++\n\n[image #f .wide data=1 alt=a style="color: red" src="x.png" h=20% w=30% y=10% x=5% zeta=2 rotate=15:]\n'
    expect(tagOf(format(src))).toBe(
      '[image #f .wide x=5% y=10% w=30% h=20% rotate=15 src="x.png" alt=a style="color: red" data=1 zeta=2:]',
    )
  })

  it('FMT-009: the known attributes follow the table, and id= and class= come before the numbers', () => {
    const src = '+++\n\n[line arrow=end y2=5px x2=10px y1=0 x1=0 step=2 class=thin id=l1:]\n'
    expect(tagOf(format(src))).toBe(
      '[line id=l1 class=thin x1=0 y1=0 x2=10px y2=5px arrow=end step=2:]',
    )
    expect(ATTRIBUTE_ORDER.slice(0, 8)).toEqual(['id', 'class', 'x', 'y', 'w', 'h', 'rotate', 'z'])
    expect(ATTRIBUTE_ORDER.at(-1)).toBe('style')
  })

  it('FMT-009: unknown attributes keep the order they were written in, after the known ones', () => {
    expect(orderTagWords(['box', 'b=1', 'x=1%', 'a=2', 'opacity=50%', 'w=2%'])).toEqual([
      'box',
      'x=1%',
      'w=2%',
      'b=1',
      'a=2',
      'opacity=50%',
    ])
  })

  it('FMT-009: values stay byte for byte: decimals and units; only quotes LANG-019 drops go', () => {
    const src =
      '+++\n\n[box w=33.333% x="12.50%" y=-0.5px h=0.25px rotate="7.25" custom="12" label="a b": Text]\n'
    expect(format(src)).toBe(
      '+++\n\n[box x=12.50% y=-0.5px w=33.333% h=0.25px rotate=7.25 custom="12" label="a b":\n  Text\n]\n',
    )
  })

  it('FMT-009: a key written twice keeps the written order, #id and id=, .class and class= included', () => {
    for (const tag of [
      '[box w=1% x=2% w=3%:]',
      '[box #a w=1% id=b:]',
      '[box .c w=1% class=d:]',
      '[box w=1% x=2% x=3:]',
    ]) {
      const src = `+++\n\n${tag}\n`
      expect(format(src)).toBe(src)
    }
  })

  it('FMT-009: a bare word, name= or role= keeps the written order', () => {
    for (const tag of [
      '[box w=1% x=2% free:]',
      '[title w=1% name=x x=2%:]',
      '[box role=a w=1% x=2%:]',
    ])
      expect(orderTagWords(readTagWords(tag))).toEqual(readTagWords(tag))
    expect(format('+++\n\n[box w=1% free x=2%:]\n')).toBe('+++\n\n[box w=1% free x=2%:]\n')
  })

  it('FMT-009: a tag already in order, a multiline opener and a nested element', () => {
    const src = '+++\n\n[box w=50% x=1%:\n  [col weight=2 w=40%:\n    Words\n  ]\n]\n'
    expect(format(src)).toBe('+++\n\n[box x=1% w=50%:\n  [col w=40% weight=2:\n    Words\n  ]\n]\n')
    expect(orderTagWords(['box', 'x=1%', 'w=2%'])).toEqual(['box', 'x=1%', 'w=2%'])
  })

  it('FMT-009: formatting a selection orders only the tags it touches', () => {
    const src = '+++\n\n[box w=1% x=1%: A]\n\n[box w=2% x=2%: B]\n'
    const at = src.indexOf('B')
    expect(format(src, { from: at, to: at })).toBe(
      '+++\n\n[box w=1% x=1%: A]\n\n[box x=2% w=2%:\n  B\n]\n',
    )
  })
})

/** The first tag's words in a text. */
const tagTokens = (src: string): string[] => {
  for (const l of scanLines(src).lines)
    if (l.kind === 'open' || l.kind === 'one') return l.tag.tokens.map((t) => t.t)
  return []
}

const readTagWords = (line: string) =>
  scanLines(`${line}\n`).lines.flatMap((l) =>
    l.kind === 'one' || l.kind === 'open' ? l.tag.tokens.map((t) => t.t) : [],
  )

const KEYS = [...ATTRIBUTE_ORDER, 'data', 'opacity', 'gap', 'zeta', 'label', 'name', 'role', 'X']
const VALUES = [
  '0',
  '5%',
  '12.5%',
  '-3.25px',
  '240px',
  '7',
  '"12"',
  '"a b"',
  '"a ] b"',
  '"x.png"',
  'end',
  '#a',
  '"color: red; padding: 8px"',
  '"1,2 3,4"',
]
const NAMES = ['box', 'image', 'line', 'callout', 'col', 'title', 'group', '', 'box #a', '.tint']
const attribute = fc
  .tuple(fc.constantFrom(...KEYS), fc.constantFrom(...VALUES))
  .map(([k, v]) => `${k}=${v}`)
const tag = fc
  .tuple(
    fc.constantFrom(...NAMES),
    fc.constantFrom('', '#e', '.c', '#e.c.d'),
    fc.array(fc.oneof({ weight: 12, arbitrary: attribute }, fc.constant('free')), {
      maxLength: 7,
    }),
  )
  .map(([name, selector, words]) => {
    const first = name.includes('#') && selector.includes('#') ? name : `${name}${selector}`
    return [first || 'box', ...words].join(' ')
  })
const element = fc.oneof(
  tag.map((h) => `[${h}: Some *text*]`),
  tag.map((h) => `[${h}:]`),
  tag.map((h) => `[${h}:\nLine one\n[${'box'} w=10% x=1%: inner]\n]`),
  fc.constantFrom('Plain text', '', '+++', '; a comment', '```\n[box w=1% x=1%: fenced]\n```'),
)
const deck = fc.array(element, { maxLength: 8 }).map((parts) => `+++\n\n${parts.join('\n')}\n`)

describe('FMT-009: properties of the attribute order', () => {
  // Hundreds of generated decks: about 2 s quiet; the limit is 4× that, times the load (`loaded`).
  it('FMT-009, LANG-019: formatting is idempotent', { timeout: loaded(8000) }, () => {
    fc.assert(
      fc.property(deck, (src) => {
        const once = format(src)
        expect(format(once)).toBe(once)
        expect(formatKoma(once).changes).toEqual([])
      }),
      { numRuns: 400 },
    )
  })

  it('FMT-009, LANG-019: formatting keeps the meaning and every word, apart from attribute order', {
    timeout: loaded(8000),
  }, () => {
    fc.assert(
      fc.property(deck, (src) => {
        const out = format(src)
        expect(said(out)).toEqual(said(src))
        expect(tagWords(out).sort()).toEqual(tagWords(src).sort())
        // A tag is in order, or its line is left as written (one the formatter cannot open
        // onto its own lines with the same meaning, for one).
        const written = new Set(src.split('\n'))
        for (const line of scanLines(out).lines)
          if (line.kind === 'open' || line.kind === 'one') {
            const words = line.tag.tokens.map((t) => t.t)
            if (!written.has(line.text)) expect(orderTagWords(words)).toEqual(words)
          }
      }),
      { numRuns: 400 },
    )
  })
})

/** The elements written in brackets, in source order. */
const written = (src: string): Node[] => {
  const found: Node[] = []
  walk(readText(src).tree, (n) => {
    if (n.src?.form !== undefined && n.src.kind === 'element') found.push(n)
    return undefined
  })
  return found
}

describe('FMT-009: a GUI edit puts a new attribute at its place and moves none', () => {
  const edit = (src: string, updates: Parameters<typeof setAttrs>[2], index = 0) => {
    const box = written(src)[index]
    const change = box && setAttrs(src, box, updates)
    if (!change) throw new Error('no change')
    return applyChange(src, change)
  }

  it('FMT-009: a new attribute goes before the first written one that comes later, else at the end', () => {
    const src = '+++\n\n[image x=5% src="a.png" alt=b:]\n'
    expect(edit(src, { w: pct(30), h: pct(20) })).toBe(
      '+++\n\n[image x=5% w=30% h=20% src="a.png" alt=b:]\n',
    )
    expect(edit(src, { custom: str('k') })).toBe(
      '+++\n\n[image x=5% src="a.png" alt=b custom=k:]\n',
    )
    expect(edit(src, { style: str('opacity: 50%'), y: pct(1) })).toBe(
      '+++\n\n[image x=5% y=1% src="a.png" alt=b style="opacity: 50%":]\n',
    )
    // A changed value stays where it is; a new one joins in its place beside it.
    expect(edit(src, { x: pct(6), crop: listValue('(0, 0, 1%, 1%)') })).toBe(
      '+++\n\n[image x=6% src="a.png" alt=b crop=(0, 0, 1%, 1%):]\n',
    )
  })

  it('FMT-009, LANG-019: a GUI edit quotes a value only where the formatter keeps the quotes', () => {
    const src = '+++\n\n[image x=5% src="a.png":]\n'
    expect(edit(src, { alt: str('plot'), custom: str('12'), note: str('a b') })).toBe(
      '+++\n\n[image x=5% src="a.png" alt=plot custom="12" note="a b":]\n',
    )
    expect(edit(src, { src: str('figs/b c.png') })).toBe(
      '+++\n\n[image x=5% src="figs/b c.png":]\n',
    )
  })

  it('FMT-009: on a tag written out of order, it goes before the first later one, and nothing moves', () => {
    const src = '+++\n\n[box style="color: red" w=10% custom=1:\n  Text\n]\n'
    expect(edit(src, { x: pct(1) })).toBe(
      '+++\n\n[box x=1% style="color: red" w=10% custom=1:\n  Text\n]\n',
    )
    expect(edit(src, { step: { type: 'number', n: 2 } })).toBe(
      '+++\n\n[box step=2 style="color: red" w=10% custom=1:\n  Text\n]\n',
    )
    // Taken out, the attribute is no place to put another before.
    expect(edit(src, { style: null, step: { type: 'number', n: 2 } })).toBe(
      '+++\n\n[box w=10% step=2 custom=1:\n  Text\n]\n',
    )
  })

  it('FMT-009: replacing a sole class on an unnamed element uses spaced selectors', () => {
    expect(edit('+++\n\n[.tint:\n  Line one\n]\n', { class: str('a b') })).toBe(
      '+++\n\n[.a .b:\n  Line one\n]\n',
    )
    expect(edit('+++\n\n[.a .b:]\n', { class: str('x y') })).toBe('+++\n\n[.x .y:]\n')
  })

  it('FMT-009: after a GUI edit on a formatted tag, format changes nothing', () => {
    for (const src of [
      '+++\n\n[image x=5% src="a.png" alt=b:]\n',
      '+++\n\n[table widths=(1, 2) style="font-size: 20px":\n  | a | b |\n  | - | - |\n  | 1 | 2 |\n]\n',
      '+++\n\n[line x1=0 y1=0 x2=10px y2=10px arrow=end:]\n',
    ]) {
      expect(format(src)).toBe(src)
      const moved = edit(src, { x: pct(10), y: pct(20), w: pct(30), h: pct(40) })
      expect(format(moved)).toBe(moved)
    }
  })

  const value = fc.oneof(
    fc.constantFrom(pct(12.5), pct(0), px(240), px(-3.5), word('end')),
    fc.string({ maxLength: 12 }).map(str),
    fc
      .constantFrom(
        'k',
        'a b',
        'a=b',
        'say "hi"',
        'a ] b',
        '[x]',
        '\\',
        '',
        '12',
        '5%',
        'x:',
        '#a',
        'é 😀',
      )
      .map(str),
  )
  const updates = fc.dictionary(
    fc.constantFrom(...KEYS.filter((k) => k !== 'name' && k !== 'role')),
    fc.option(value, { nil: null }),
    {
      minKeys: 1,
      maxKeys: 4,
    },
  )
  const shaped = fc.oneof(
    tag.map((h) => `[${h}:]`),
    tag.map((h) => `[${h}:\n  Line one\n]`),
  )

  // Hundreds of generated edits: about 1 s quiet; the limit is 4× that, times the load (`loaded`).
  it('FMT-009, LANG-014: after any GUI edit on a formatted tag, format changes nothing', {
    timeout: loaded(6000),
  }, () => {
    fc.assert(
      fc.property(shaped, updates, (element, asked) => {
        const src = format(`+++\n\n${element}\n`)
        fc.pre(ordered(src))
        const box = written(src)[0]
        const change = box && setAttrs(src, box, asked)
        fc.pre(Boolean(change))
        const moved = applyChange(src, change as NonNullable<typeof change>)
        expect(format(moved)).toBe(moved)
      }),
      { numRuns: 400 },
    )
  })

  /** Whether a formatted text's first tag is in FMT-009's order and the formatter orders it. */
  const ordered = (src: string) => {
    const [selector = '', ...words] = tagTokens(src)
    const written = words.filter((word) => !SELECTOR_PART.test(word))
    const keys = written.map((w) => ATTRIBUTE_ASSIGNMENT.exec(w)?.[1] ?? '')
    const ranks = keys.map(attributeRank)
    const compact = SELECTOR.exec(selector)
    if (compact?.[2]) keys.push('id')
    for (const part of words) if (SELECTOR_PART.test(part) && part.startsWith('#')) keys.push('id')
    if (compact?.[3] || words.some((word) => SELECTOR_PART.test(word) && word.startsWith('.')))
      keys.push('class')
    return (
      format(src) === src &&
      !keys.includes('') &&
      new Set(keys).size === keys.length &&
      ranks.every((rank, i) => (ranks[i - 1] ?? -1) <= rank)
    )
  }
  const editedFormats = (src: string, asked: Parameters<typeof setAttrs>[2]) => {
    const box = written(src)[0]
    const change = box && setAttrs(src, box, asked)
    fc.pre(Boolean(change))
    const moved = applyChange(src, change as NonNullable<typeof change>)
    expect(format(moved)).toBe(moved)
    return moved
  }

  // Hundreds of generated edits: about 1 s quiet; the limit is 4× that, times the load (`loaded`).
  it('FMT-009, LANG-014: an edit that takes written attributes out and puts others in leaves a formatted tag formatted', {
    timeout: loaded(6000),
  }, () => {
    fc.assert(
      fc.property(
        shaped,
        fc.array(fc.nat(10), { maxLength: 4 }),
        updates,
        (element, out, asked) => {
          const src = format(`+++\n\n${element}\n`)
          fc.pre(ordered(src))
          const keys = tagTokens(src)
            .slice(1)
            .flatMap((w) => {
              const key = ATTRIBUTE_ASSIGNMENT.exec(w)?.[1]
              return key ? [key] : []
            })
          fc.pre(keys.length > 0)
          const removed = Object.fromEntries(out.map((n) => [keys[n % keys.length] ?? '', null]))
          // The new attributes go in place of the ones taken out, in one edit.
          editedFormats(src, { ...removed, ...asked })
        },
      ),
      { numRuns: 400 },
    )
  })

  const END = {
    from: { key: 'from', side: 'from-side', at: 'from-at', x: 'x1', y: 'y1' },
    to: { key: 'to', side: 'to-side', at: 'to-at', x: 'x2', y: 'y2' },
  }
  const lineHead = fc
    .record({
      start: fc.constantFrom(
        'x1=0 y1=0',
        'from=#a',
        'from=#a from-side=top',
        'from=#a from-side=left from-at=25%',
      ),
      end: fc.constantFrom(
        'x2=10px y2=5px',
        'to=#b',
        'to=#b to-side=right',
        'to=#b to-side=right to-at=40%',
      ),
      rest: fc.subarray([
        'arrow=end',
        'label-at=30%',
        'style="stroke-width: 4px"',
        'custom=k',
        'step=2',
      ]),
      label: fc.boolean(),
    })
    .map(
      ({ start, end, rest, label }) =>
        `[line ${[start, end, ...rest].join(' ')}:${label ? '\n  Label\n]' : ']'}`,
    )
  const lineEdit = fc.record({
    end: fc.constantFrom(END.from, END.to),
    connect: fc.boolean(),
    side: fc.option(fc.constantFrom('top', 'right', 'bottom', 'left'), { nil: undefined }),
    at: fc.option(fc.constantFrom(pct(10), pct(75)), { nil: undefined }),
  })

  // Hundreds of generated edits: about 1 s quiet; the limit is 4× that, times the load (`loaded`).
  it('FMT-009, INS-010, INS-014: a line end connected to a box or let go keeps a formatted tag formatted', {
    timeout: loaded(6000),
  }, () => {
    fc.assert(
      fc.property(lineHead, lineEdit, (element, { end, connect, side, at }) => {
        const src = format(`+++\n\n[box #a: A]\n[box #b: B]\n[box #c: C]\n${element}\n`)
        const line = src.slice(src.indexOf('[line'))
        fc.pre(ordered(line))
        const box = written(src).find(
          (n) => n.src?.head && src.slice(n.src.head.from).startsWith('line'),
        )
        // As the canvas writes it: the end's point, side and place go, and its box comes in, or
        // the other way round when the end is let go.
        const asked: Parameters<typeof setAttrs>[2] = connect
          ? {
              [end.x]: null,
              [end.y]: null,
              [end.side]: null,
              [end.at]: null,
              [end.key]: word('#c'),
              ...(side ? { [end.side]: word(side) } : {}),
              ...(side && at ? { [end.at]: at } : {}),
            }
          : {
              [end.key]: null,
              [end.side]: null,
              [end.at]: null,
              [end.x]: px(400),
              [end.y]: px(300),
            }
        const change = box && setAttrs(src, box, asked)
        fc.pre(Boolean(change))
        const moved = applyChange(src, change as NonNullable<typeof change>)
        expect(format(moved)).toBe(moved)
      }),
      { numRuns: 400 },
    )
  })

  it('FMT-009, INS-014: an end dragged onto a box is written in its place, not where its point was', () => {
    const src = '+++\n\n[line x2=800px y2=500px from=#a arrow=end:]\n'
    expect(edit(src, { x2: null, y2: null, to: word('#b') })).toBe(
      '+++\n\n[line from=#a to=#b arrow=end:]\n',
    )
    expect(
      edit('+++\n\n[line from=#a to=#b arrow=end:]\n', { to: null, x2: px(10), y2: px(20) }),
    ).toBe('+++\n\n[line x2=10px y2=20px from=#a arrow=end:]\n')
  })
})
