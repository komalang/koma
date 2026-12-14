import { readFileSync } from 'node:fs'
import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { tokenDocument } from '../../../../../tests/fixtures/source-analysis'
import { settingSpans } from './format/highlight-standard'
import { type readText, readWritten } from './text'
import { type SyntaxTag, tokenize } from './tokens'
import { text } from './tree'

/** Each token as `tag text`, in order. */
const tagged = (src: string) => tokenize(src).map((t) => `${t.tag} ${src.slice(t.from, t.to)}`)
const of = (src: string, tag: SyntaxTag) =>
  tokenize(src)
    .filter((t) => t.tag === tag)
    .map((t) => src.slice(t.from, t.to))

const LINES = [
  '',
  '===',
  'title: X',
  '+++',
  '--- intro #a .b layout=cover',
  '[title: Hi $x$]',
  '[title: Hi]',
  '[box x=1 y=2: a `c`]',
  '[col weight=3:]',
  '[TODO]',
  '[box .tint x=62',
  ']',
  '```',
  '$$',
  '$$x$$',
  '; note',
  'text $x$ and `c`',
  '[0, 1)',
  '[a',
  '  [box :  spaced ]  ',
]

describe('tokenize', () => {
  it('LANG-018: simple settings have exactly the same spans as the YAML parser', () => {
    for (const ending of ['\n', '\r\n']) {
      for (const body of [
        'layout: content\nid: page-1\ntitle: 東京\n',
        'layout: content\nid: page-1\ntitle: demo_2\n',
        'active: true\nempty: null\ntitle: "quoted" # keep\n',
        'items: [one, 2]\n',
      ]) {
        const yaml = body.replaceAll('\n', ending)
        const source = `===${ending}${yaml}===${ending}`
        const offset = 3 + ending.length
        const expected = settingSpans(yaml).map(({ from, to, kind }) => ({
          from: from + offset,
          to: to + offset,
          tag: kind,
        }))
        const actual = tokenize(source).filter((token) => token.tag !== 'front-rule')
        expect(actual, JSON.stringify({ body, ending })).toEqual(expected)
      }
    }
    fc.assert(
      fc.property(fc.stringMatching(/^[A-Za-z_][A-Za-z0-9_-]{0,20}$/), (value) => {
        const yaml = `value: ${value}\n`
        const source = `===\n${yaml}===\n`
        const expected = settingSpans(yaml).map(({ from, to, kind }) => ({
          from: from + 4,
          to: to + 4,
          tag: kind,
        }))
        expect(tokenize(source).filter((token) => token.tag !== 'front-rule')).toEqual(expected)
      }),
      { numRuns: 500 },
    )
  })
  it('LANG-018: repeated complete table and math runs retain fresh-parse tokens at each offset', () => {
    for (const ending of ['\n', '\r\n']) {
      const content = '| **A** | $x$\n| - | -\n| one | two\n\nText with $y$ 😀'
      const chunks = [
        `[main:\n${content}\n]\n`,
        '; offset changes 😀\n',
        `[box:\n${content}\n]\n`,
      ].map((chunk) => chunk.replaceAll('\n', ending))
      let offset = 0
      const expected = chunks.flatMap((chunk) => {
        const tokens = tokenize(chunk).map((token) => ({
          ...token,
          from: token.from + offset,
          to: token.to + offset,
        }))
        offset += chunk.length
        return tokens
      })
      expect(tokenize(chunks.join(''))).toEqual(expected)
    }
  })

  it('LANG-018: repeated Markdown retains exact ranges across content contexts and subsequent edits', () => {
    for (const ending of ['\n', '\r\n'])
      for (const payload of ['**bold** [link](https://example.com) 😀', '*edited* `code` $x$']) {
        const chunks = [
          `; prefix 😀\n[title: ${payload}]\n`,
          `[main:\n${payload}\n]\n`,
          `[box: ${payload}]\n`,
          `\`\`\`text\n${payload}\n\`\`\`\n`,
          `[main:\n${payload}\n]\n`,
        ].map((chunk) => chunk.replaceAll('\n', ending))
        let offset = 0
        const expected = chunks.flatMap((chunk) => {
          const tokens = tokenize(chunk).map((token) => ({
            ...token,
            from: token.from + offset,
            to: token.to + offset,
          }))
          offset += chunk.length
          return tokens
        })
        expect(tokenize(chunks.join(''))).toEqual(expected)
      }
  })

  it('LANG-018: Markdown standard roles stay inside content and never turn links or images into Koma tags', () => {
    const source =
      '[main:\n# Heading\n\n[Read](https://example.com) ![Plot](plot.png)\n**strong** *em* ~~gone~~ `code`\n]\n'
    expect(of(source, 'name')).toEqual(['main'])
    // An image is read on a line of its own; inside a paragraph `!` stays text before a link,
    // and the colour follows that reading (LANG-018).
    expect(of(source, 'link')).toEqual(['Read', 'Plot'])
    expect(of(source, 'image')).toEqual([])
    expect(of(source, 'url')).toEqual(['https://example.com', 'plot.png'])
    expect(of('[main:\n![Plot](plot.png)\n]\n', 'image')).toEqual(['Plot'])
    expect(of(source, 'strong')).toEqual(['strong'])
    expect(of(source, 'em')).toEqual(['em'])
    expect(of(source, 'strike')).toEqual(['gone'])
    expect(of(source, 'code')).toEqual(['code'])
  })
  it('LANG-018: bounded YAML uses standard scalar roles and comments without changing renderer settings', () => {
    const source =
      '===\ncount: 0x2a\nactive: true\nnothing: null\ntitle: "17%" # literal\nitems: [one, 2]\n===\n[title: Outside]\n'
    const roles = tokenize(source).map((t) => [t.tag, source.slice(t.from, t.to)])
    expect(roles).toContainEqual(['setting-number', '0x2a'])
    expect(roles).toContainEqual(['setting-number', '2'])
    expect(roles).toContainEqual(['setting-bool', 'true'])
    expect(roles).toContainEqual(['setting-null', 'null'])
    expect(roles).toContainEqual(['setting-string', '"17%"'])
    expect(roles).toContainEqual(['comment', '# literal'])
    expect(of(source, 'name')).toEqual(['title'])
  })

  it('LANG-018: shared Web/extension fixtures distinguish selector, key and canonical value types with exact UTF16 spans', () => {
    const fixtures = JSON.parse(readFileSync('tests/fixtures/koma-syntax-tokens.json', 'utf8')) as {
      name: string
      source: string
      tokens: [string, string][]
    }[]
    for (const fixture of fixtures) {
      let cursor = 0
      const expected = fixture.tokens.map(([tag, text]) => {
        const from = fixture.source.indexOf(text, cursor)
        expect(from, fixture.name).toBeGreaterThanOrEqual(cursor)
        cursor = from + text.length
        return { tag, from, to: cursor }
      })
      expect(tokenize(fixture.source), fixture.name).toEqual(expected)
    }
  })
  it('LANG-018: presenter prose is one opaque notes role, its triplequote boundaries a delimiter', () => {
    const source = '; A comment\n"""\nPresenter 😀 / 発表者\n"""\n'
    expect(of(source, 'comment')).toEqual(['; A comment'])
    expect(of(source, 'notes')).toEqual(['Presenter 😀 / 発表者'])
    expect(of(source, 'notes-rule')).toEqual(['"""', '"""'])
    expect(of(source, 'strong')).toEqual([])
  })
  it('LANG-004 LANG-018: directions skip escapes, empty pairs, code, math and comments', () => {
    const lines = [
      'Say [[ point 😀 ]] now.',
      String.raw`\[[escaped]] and [[]] and [[  ]]`,
      'Single `[[literal]]` and double ``[[more literal]]``.',
      'A code span with `',
      '[[literal on a second line]]` remains spoken source.',
      'Inside $[[math]]$. Then [[続ける]].',
      '~~~',
      '[[fenced]]',
      '~~~',
      '$$',
      '[[display math]]',
      '$$',
      '; [[comment]]',
      '[[',
      '  ; [[comment inside the block]]',
      '  Private words.',
      ']]',
    ]
    const source = ['"""', ...lines, '"""'].join('\n')
    expect(of(source, 'notes-direction')).toEqual([' point 😀 ', '続ける'])
    expect(of(source, 'notes-direction-mark')).toEqual(['[[', ']]', '[[', ']]', '[[', ']]'])
    expect(of(source, 'notes-aside')).toEqual(['  Private words.'])
    expect(of(source, 'comment')).toEqual(['; [[comment]]', '; [[comment inside the block]]'])
    expect(of(source, 'notes')).toContain('[[display math]]')
    expect(of(source, 'notes')).toContain('[[fenced]]')
  })

  it('LANG-004 LANG-018: an unclosed aside ends at its notes or page boundary', () => {
    const src = '"""\r\n[[\r\n  Unspoken 😀\r\n+++\r\n[title: New page]\r\n'
    expect(of(src, 'notes-direction-mark')).toEqual(['[['])
    expect(of(src, 'notes-aside').map((text) => text.trimEnd())).toEqual(['  Unspoken 😀'])
    expect(of(src, 'name')).toEqual(['title'])
  })

  it('LANG-018: empty and unclosed notes retain the same delimiter role without changing source', () => {
    expect(of('"""\n"""\n', 'notes-rule')).toEqual(['"""', '"""'])
    expect(of('"""\n', 'notes-rule')).toEqual(['"""'])
    expect(of('```\n"""\n```\n', 'notes-rule')).toEqual([])
    expect(of('```\n"""\n```\n', 'notes')).toEqual([])
    // What follows an opening boundary on its line stays opaque notes, not part of the delimiter.
    expect(of('""" lang=ja\nText\n"""\n', 'notes-rule')).toEqual(['"""', '"""'])
    expect(of('""" lang=ja\nText\n"""\n', 'notes')).toEqual([' lang=ja', 'Text'])
  })
  it('LANG-018: note colour follows reader boundaries without leaking into code or the next page', () => {
    const src =
      '```text\n"""\nNot notes\n"""\n```\n"""\nPrivate **literal**\n+++\n\n[title: Visible]\n'
    expect(of(src, 'notes')).toEqual(['Private **literal**'])
    expect(of(src, 'notes-rule')).toEqual(['"""'])
    expect(of(src, 'strong')).toEqual([])
    expect(of(src, 'code-block')).toContain('Not notes')
    expect(of(src, 'name')).toEqual(['title'])
    expect(of(src, 'text')).toContain('Visible')
    const crlf = '"""\r\n発表者 😀\r\n"""\r\nOutside\r\n'
    expect(of(crlf, 'notes').map((s) => s.trimEnd())).toEqual(['発表者 😀'])
    expect(of(crlf, 'notes-rule')).toEqual(['"""', '"""'])
    expect(of(crlf, 'text').map((s) => s.trimEnd())).toContain('Outside')
  })
  it('LANG-018: incomplete YAML cannot invent settings or notes tokens past its reader boundary', () => {
    const source =
      '===\nlayout: cover\n[title: Quarantined]\n+++\n\n[title: Visible]\n"""\nPrivate\n"""\n'
    expect(of(source, 'setting-key')).toEqual([])
    expect(of(source, 'setting-value')).toEqual([])
    expect(of(source, 'name')).toEqual(['title'])
    expect(of(source, 'code-block')).toContain('[title: Quarantined]')
    expect(of(source, 'notes')).toEqual(['Private'])
    expect(of(source, 'notes-rule')).toEqual(['"""', '"""'])
  })
  it("LANG-002: the === lines around the deck's settings are tagged apart from page lines", () => {
    expect(tagged('===\ntitle: Talk\n===\n[title: One]\n+++\n').slice(0, 6)).toEqual([
      'front-rule ===',
      'setting-key title',
      'separator :',
      'setting-value Talk',
      'front-rule ===',
      'bracket [',
    ])
    expect(tagged('===\ntitle: Talk\n===\n[title: One]\n+++\n').at(-1)).toBe('page-break +++')
  })

  it('LANG-004: tags every piece of a tag, page line, setting and comment', () => {
    const src =
      '===\ntitle: Talk\n===\n+++\n---\nlayout: section\nid: cmp\nclass: wide\n---\n[box #memo .tint x=62 w="a b" dir=rtl: Edit **either** side]\n[col weight=3:\n- fast\n]\n; a note\n'
    expect(tagged(src)).toEqual([
      'front-rule ===',
      'setting-key title',
      'separator :',
      'setting-value Talk',
      'front-rule ===',
      'page-break +++',
      'front-rule ---',
      'setting-key layout',
      'separator :',
      'setting-value section',
      'setting-key id',
      'separator :',
      'setting-value cmp',
      'setting-key class',
      'separator :',
      'setting-value wide',
      'front-rule ---',
      'bracket [',
      'name box',
      'id #memo',
      'class .tint',
      'attr-name x',
      'separator =',
      'attr-number 62',
      'attr-name w',
      'separator =',
      'attr-string "a b"',
      'attr-name dir',
      'separator =',
      'attr-string rtl',
      'separator :',
      'text Edit ',
      'mark **',
      'strong either',
      'mark **',
      'text  side',
      'bracket ]',
      'bracket [',
      'name col',
      'attr-name weight',
      'separator =',
      'attr-number 3',
      'separator :',
      'mark -',
      'text  fast',
      'bracket ]',
      'comment ; a note',
    ])
  })

  it('LANG-005: content after the tag is text only after `:`', () => {
    expect(of('+++\n\n[title Koma]', 'bracket')).toEqual([])
    expect(tagged('[title: Koma]')).toEqual([
      'bracket [',
      'name title',
      'separator :',
      'text Koma',
      'bracket ]',
    ])
    expect(tagged('[box : x=5]')).toEqual([
      'bracket [',
      'name box',
      'separator :',
      'text x=5',
      'bracket ]',
    ])
  })

  it('LANG-006: brackets that stay text, broken or unclosed, are tagged as text', () => {
    expect(of('+++\n[TODO]\n[0, 1)\n[[wiki]]', 'bracket')).toEqual([])
    const unclosed = '+++\n\n[box x=1:\nstill text\n+++\n'
    expect(of(unclosed, 'bracket')).toEqual([])
    expect(of(unclosed, 'text')).toEqual(['[box x=1:', 'still text'])
    expect(of('+++\n\n]', 'text')).toEqual([']'])
    expect(of(unclosed, 'page-break')).toEqual(['+++', '+++'])
    const closed = '+++\n\n[box x=1:\nstill text\n  ***\n]'
    expect(of(closed, 'bracket')).toEqual(['[', ']'])
    expect(of(closed, 'page-break')).toEqual(['+++'])
    expect(of(closed, 'mark')).toContain('***')
  })

  it('LANG-018: standard fenced code has block and delimiter roles without recognizing Koma tags or notes', () => {
    const source = '```text\n[box x=1: Literal]\n"""\n```\n'
    const roles = tokenize(source).map((t) => [t.tag, source.slice(t.from, t.to)])
    expect(roles).toContainEqual(['code-block', '[box x=1: Literal]'])
    expect(roles).toContainEqual(['code-block', '"""'])
    expect(of(source, 'mark')).toEqual(['```', '```'])
    expect(of(source, 'name')).toEqual([])
    expect(of(source, 'notes')).toEqual([])
  })
  it('LANG-011, LANG-012: code and math are tagged as the reader reads them; fences hide structure', () => {
    const src =
      '+++\n\nSee `a $b$` and $x$, not $5 and $10.\n```\n[box x=1: a]\n---\n```\n$$\n]\n$$\n$$y$$'
    expect(of(src, 'code')).toEqual(['a $b$'])
    expect(of(src, 'code-block')).toEqual(['[box x=1: a]', '---'])
    expect(of(src, 'math')).toEqual(['$x$', '$$', '$$', '$$y$$'])
    expect(of(src, 'tex-bracket')).toEqual([']'])
    expect(of(src, 'bracket')).toEqual([])
    expect(of(src, 'page-break')).toEqual(['+++'])
  })

  it('LANG-018: marks inside the text are tagged as the reader reads them', () => {
    const src =
      '+++\nSome **bold `x`**, *it*, ~~gone~~, [a link](https://x.io), <https://y.io>, see https://z.io.\n[TODO] 2*3*4 file_name'
    expect(of(src, 'strong')).toEqual(['bold '])
    expect(of(src, 'code')).toEqual(['x'])
    expect(of(src, 'em')).toEqual(['it', '3'])
    expect(of(src, 'strike')).toEqual(['gone'])
    expect(of(src, 'link')).toEqual(['a link'])
    expect(of(src, 'url')).toEqual(['https://x.io', 'https://y.io', 'https://z.io'])
    expect(of(src, 'mark')).toEqual([
      '**',
      '`',
      '`**',
      '*',
      '*',
      '~~',
      '~~',
      '[',
      '](',
      ')',
      '<',
      '>',
      '*',
      '*',
    ])
    // Literal unresolved brackets stay ordinary; intraword asterisks follow CommonMark emphasis.
    const last = tagged(src).at(-1)
    expect(last).toBe('text 4 file_name')
  })

  it('LANG-018: line marks are tagged as the reader reads the lines: headings, lists, quotes, tables, images', () => {
    const src = [
      '+++',
      '[box',
      '## Steps *now*',
      '- one',
      '  2. two `x`',
      '> said **so**',
      '| A | B |',
      '| --- | --: |',
      '| 1 | [x](y) |',
      '',
      '![a plot](figs/p.svg)',
      ']',
      '[title: # not a heading in a title line? it is]',
    ].join('\n')
    expect(of(src, 'heading')).toEqual([
      ' Steps ',
      ' A ',
      ' B ',
      ' not a heading in a title line? it is',
    ])
    expect(of(src, 'em')).toEqual(['now'])
    expect(of(src, 'code')).toEqual(['x'])
    expect(of(src, 'strong')).toEqual(['so'])
    expect(of(src, 'link')).toEqual(['x'])
    expect(of(src, 'image')).toEqual(['a plot'])
    expect(of(src, 'url')).toEqual(['y', 'figs/p.svg'])
    // `  2.` is read as a nested list item, so its marker is a mark (LANG-018).
    expect(of(src, 'mark')).toEqual([
      '##',
      '*',
      '*',
      '-',
      '2.',
      '`',
      '`',
      '>',
      '**',
      '**',
      '|',
      '|',
      '|',
      '| --- | --: |',
      '|',
      '|',
      '[',
      '](',
      ')',
      '|',
      '![',
      '](',
      ')',
      '#',
    ])
  })

  it('LANG-018: a table row is tagged as the reader splits it, with or without its closing pipe', () => {
    for (const row of [
      '| **bold** | [x](y)',
      '| **bold** | [x](y) |',
      '  | **bold** | [x](y) |  ',
    ]) {
      const src = `+++\n${row}\n| - | - |\n`
      expect(of(src, 'strong'), row).toEqual(['bold'])
      expect(of(src, 'link'), row).toEqual(['x'])
      expect(of(src, 'url'), row).toEqual(['y'])
    }
    // GFM marks the escaped pipe as an escape, while keeping it inside its cell.
    const escaped = '+++\n| a \\| b | c |\n| - | - |\n'
    expect(of(escaped, 'mark')).toEqual(['|', '\\|', '|', '|', '| - | - |'])
  })

  it('LANG-018: invalid YAML recovery retains unknown literal source and YAML comments', () => {
    const source = '===\n  [box :  spaced ]  \n# note\n===\n'
    const tokens = tokenize(source)
    expect(of(source, 'comment')).toEqual(['# note'])
    expect(of(source, 'name')).toEqual([])
    for (let i = 0; i < source.length; i++)
      if (/\S/.test(source[i] ?? '')) expect(tokens.some((t) => t.from <= i && t.to > i)).toBe(true)
  })
  it('LANG-004: tokens are in order, never overlap, cover every written character, and agree with the reader', () => {
    fc.assert(
      fc.property(fc.array(fc.constantFrom(...LINES), { maxLength: 24 }), (lines) => {
        const src = lines.join('\n')
        const tokens = tokenize(src)
        const covered = new Set<number>()
        let end = 0
        for (const t of tokens) {
          expect(t.from).toBeGreaterThanOrEqual(end)
          expect(t.to).toBeGreaterThan(t.from)
          end = t.to
          for (let k = t.from; k < t.to; k++) covered.add(k)
        }
        for (let k = 0; k < src.length; k++)
          if (/\S/.test(src[k] ?? '')) expect(covered.has(k)).toBe(true)
        // A `[` is tagged as a bracket exactly where the reader starts a koma.
        const opened = tokens
          .filter((t) => t.tag === 'bracket' && src[t.from] === '[')
          .map((t) => t.from)
        const read: number[] = []
        const walk = (n: ReturnType<typeof readText>['tree']) => {
          for (const c of n.children)
            if (typeof c !== 'string') {
              if (c.src && text(c, 'role') !== 'page') read.push(c.src.from)
              walk(c)
            }
        }
        walk(readWritten(src).tree)
        expect(opened).toEqual(read.sort((a, b) => a - b))
      }),
      { numRuns: 2000 },
    )
  })

  it('LANG-018: tokenizes all 200 pages while reusing repeated content within the call', () => {
    const small: boolean[] = [],
      large: boolean[] = []
    tokenize(tokenDocument(1), undefined, (hit) => small.push(hit))
    const src = tokenDocument(200)
    const tokens = tokenize(src, undefined, (hit) => large.push(hit))
    expect(tokens.length).toBeGreaterThan(200 * 30)
    // Only each added page's label and title payload differ; common runs are reused.
    expect(large.filter((hit) => !hit)).toHaveLength(small.filter((hit) => !hit).length + 199 * 2)
    expect(large.filter(Boolean).length).toBeGreaterThanOrEqual(199)
    expect(
      tokens.every((token, i) => token.from >= (tokens[i - 1]?.to ?? 0) && token.to <= src.length),
    ).toBe(true)
  })
})

it('SRC-003, LANG-018: TeX roles stay inside inline, fenced and explicit math', () => {
  const source = [
    '[main: \\outside then $\\Omega_\\mathrm{A}^2$]',
    '$$',
    '\\text{量子ビット} & \\\\ % a comment',
    '$$',
    '[math: \\sin{x]',
    '[math:',
    '  \\frac{4}{2}',
    ']',
  ].join('\n')
  const tokens = tokenize(source)
  const tagAt = (word: string) => {
    const from = source.indexOf(word)
    return tokens.find((token) => token.from <= from && token.to > from)?.tag
  }
  expect(tagAt('\\outside')).toBe('text')
  expect(tagAt('\\Omega')).toBe('tex-command')
  expect(tagAt('_')).toBe('tex-operator')
  expect(tagAt('{')).toBe('tex-bracket')
  expect(tagAt('A}')).toBe('math')
  expect(tagAt('2$')).toBe('tex-number')
  expect(tagAt('&')).toBe('tex-operator')
  expect(tagAt('\\\\')).toBe('tex-operator')
  expect(tagAt('% a comment')).toBe('tex-comment')
  expect(tagAt('\\sin')).toBe('tex-command')
  expect(tagAt('\\frac')).toBe('tex-command')
})
