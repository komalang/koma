import { describe, expect, it } from 'vitest'
import { check, printNode } from './core'
import { applyChange, readText, readWritten, resolve, setAttrs } from './text'
import {
  attr,
  isContainer,
  type Node,
  nodes,
  pages,
  pct,
  str,
  text,
  textOf,
  walk,
  word,
} from './tree'

const doc = (body: string) => `+++

${body}`
const read = (body: string) => readText(doc(body))
/** Every node with this head, in order. */
const all = (n: Node, head: string): Node[] =>
  nodes(n).flatMap((c) => [...(c.head === head ? [c] : []), ...all(c, head)])
/** The boxes written with brackets; a run of bare text is a box too, but not a written one. */
const boxes = (n: Node): Node[] =>
  all(n, 'container').filter((k) => !text(k, 'role') && k.generated !== 'unplaced-text')
/** The boxes runs of bare text are (LANG-008). */
const bare = (n: Node): Node[] => all(n, 'container').filter((k) => k.generated === 'unplaced-text')
const named = (n: Node, name: string) => all(n, 'container').filter((k) => text(k, 'name') === name)

const slides =
  '===\ntitle: Two ways\nsize: 16:9\ntheme: default\n===\n\n+++\n\n[label: Intro]\n[title: Koma]\n\n+++\n---\nid: cmp\nclass: wide\n---\n[title: Two ways]\n[main:\n[col weight=3:\n# Write\n- fast\n]\n[col weight=2:\n# Place\n- precise\n]\n]\n[box .tint x=62% y=80% w=33% h=15%: Edit **either** side]\n; check the numbers\n"""\nStress the speed.\n"""\n'

describe('Koma text', () => {
  it('LANG-001: Koma text reads into a core tree of its pages that the shape check accepts', () => {
    const { tree, findings } = readText(slides)
    expect(findings).toEqual([])
    expect(pages(tree).length).toBe(2)
    expect(check(tree)).toEqual([])
  })

  it('LANG-002: the settings in the === block give the deck its name, theme and page size', () => {
    const { tree } = readText(slides)
    expect(text(tree, 'title')).toBe('Two ways')
    expect(text(tree, 'theme')).toBe('default')
    expect(attr(tree, 'w')).toEqual({ type: 'length', n: 1920, unit: 'px' })
    const a4 = readText('===\nsize: A4\n===\n+++\n').tree
    expect(attr(a4, 'w')).toEqual({ type: 'length', n: 794, unit: 'px' })
    expect(readText('+++\n\n[title: A]').findings).toEqual([])
    expect(readText('===\nsize: huge\n===\n').findings.map((f) => f.code)).toEqual(['bad-size'])
  })

  it('LANG-002: comments and blank lines among the settings start no page', () => {
    for (const head of [
      '===\ntitle: A\n\n# a note\n===\n\n',
      '===\n# a note\n\ntitle: A\n===\n\n',
      '; a note\n\n',
    ]) {
      const { tree, findings } = readText(`${head}+++\n\n[title: x]\n`)
      expect(pages(tree)).toHaveLength(1)
      expect(findings).toEqual([])
    }
    expect(text(readText('===\n# a note\ntitle: A\n===\n+++\n').tree, 'title')).toBe('A')
    // Text before the first `+++` is still a page of its own.
    expect(pages(readText('title: A\n\nHello\n+++\n\n[title: x]\n').tree)).toHaveLength(2)
  })

  it("LANG-002: the deck's settings sit between === lines at the top, and the first page follows them", () => {
    const deck = readText('===\ntitle: Talk\nsize: A4\n===\n[title: One]\n\n+++\n\n[title: Two]\n')
    // Paper with no kind is slides, and says so as the lightest note (PAGE-003).
    expect(deck.findings).toEqual([{ level: 'note', code: 'type-not-set', line: 3, detail: 'A4' }])
    expect(text(deck.tree, 'title')).toBe('Talk')
    expect(attr(deck.tree, 'w')).toEqual({ type: 'length', n: 794, unit: 'px' })
    expect(deck.settings).toEqual({ title: 'Talk', size: 'A4' })
    expect(pages(deck.tree)).toHaveLength(2)
    // With a comment and blank lines around and inside it.
    const spaced = readText(
      '\n; the deck\n===\ntitle: Talk\n\n# its language\nlang: en\n===\n\n[title: One]\n',
    )
    expect(spaced.findings).toEqual([])
    expect(spaced.settings).toEqual({ title: 'Talk', lang: 'en' })
    expect(pages(spaced.tree)).toHaveLength(1)
    // An empty block says nothing, and the first page still follows it.
    const empty = readText('===\n===\n[title: One]\n')
    expect(empty.settings).toEqual({})
    expect(pages(empty.tree)).toHaveLength(1)
  })

  it('LANG-002: a first page with words of its own starts with --- after the block, or at the top without one', () => {
    for (const src of [
      '===\ntitle: Talk\n===\n\n+++\n---\nlayout: cover\nid: first\n---\n[title: One]\n',
      '+++\n---\nlayout: cover\nid: first\n---\n[title: One]\n',
    ]) {
      const [first, ...rest] = pages(readText(src).tree)
      expect(rest).toEqual([])
      expect(first && text(first, 'layout')).toBe('cover')
      expect(first && text(first, 'id')).toBe('first')
    }
  })

  it("LANG-002: --- at the top is a page, never the deck's settings; an unclosed === is text, and said", () => {
    // `---` / `title: Talk` / `---` is the first page's block, where `name` is out of scope.
    const dashes = readText('+++\n---\ntitle: Talk\n---\n[title: B]\n')
    expect(dashes.settings).toEqual({})
    expect(pages(dashes.tree)).toHaveLength(1)
    expect(dashes.findings.map((f) => f.code)).toEqual(['setting-out-of-scope'])
    expect(pages(readText('+++\n\n+++\n').tree)).toHaveLength(2)
    const open = readText('===\ntitle: Talk\n')
    expect(open.settings).toEqual({})
    expect(open.findings.map((f) => f.code)).toEqual(['unclosed-settings'])
    expect(pages(open.tree)).toHaveLength(0)
    expect(readText('===\ntitle: Talk\nHello\n===\n').findings.map((f) => f.code)).toContain(
      'bad-yaml',
    )
    // Only at the top: further down, === is text (a Markdown heading's underline).
    expect(readText('[title: A]\n===\ntitle: Talk\n===\n').settings).toEqual({})
    // Inside a code fence it is code.
    expect(readText('```\n===\ntitle: Talk\n===\n```\n').settings).toEqual({})
  })

  describe("a page's settings block (LANG-020)", () => {
    const codes = (src: string) => readText(src).findings.map((f) => f.code)
    const page = (src: string, n: number) => pages(readText(src).tree)[n - 1]

    it("LANG-020: a block right after a page's --- sets that page only, and the next page goes back", () => {
      const src =
        '===\ntitle: T\nlayout: cover\n===\n[title: A]\n\n+++\n---\nlayout: section\nid: two\nclass: dark\n---\n[title: B]\n\n+++\n\n[title: C]\n'
      expect(codes(src)).toEqual([])
      expect(pages(readText(src).tree)).toHaveLength(3)
      expect(text(page(src, 1) as Node, 'layout')).toBe('cover')
      const second = page(src, 2) as Node
      expect([text(second, 'layout'), text(second, 'id'), text(second, 'class')]).toEqual([
        'section',
        'two',
        'dark',
      ])
      // No carry-over: the third page takes the deck's layout again.
      expect(text(page(src, 3) as Node, 'layout')).toBe('cover')
    })

    it("LANG-020: the first page takes a block after the file's first ---, with or without the deck's", () => {
      for (const src of [
        '+++\n---\nlayout: cover\n---\n[title: A]\n',
        '===\ntitle: T\n===\n+++\n---\nlayout: cover\n---\n[title: A]\n',
      ]) {
        expect(pages(readText(src).tree)).toHaveLength(1)
        expect(text(page(src, 1) as Node, 'layout')).toBe('cover')
      }
    })

    it('LANG-020: a block is read by its form; keys out of scope and unknown keys are kept, said, and do nothing', () => {
      const src = '[title: A]\n+++\n---\nlayout: section\ntitle: U\nlayuot: grid\n---\n[title: B]\n'
      expect(pages(readText(src).tree)).toHaveLength(2)
      expect(text(page(src, 2) as Node, 'layout')).toBe('section')
      expect(codes(src)).toEqual(['setting-out-of-scope', 'unknown-setting'])
      // A page key in the deck's block is out of its scope too.
      expect(codes('===\nid: deck\n===\n[title: A]\n')).toEqual(['setting-out-of-scope'])
    })

    it("LANG-020: blank lines, text, an unclosed block or a blank line after --- leave the lines as the page's text", () => {
      const two = (src: string) => pages(readText(src).tree).length
      expect(two('[title: A]\n+++\n\nlayout: cols\n+++\n')).toBe(3)
      expect(two('[title: A]\n+++\n\nlayout: cols\n[col1: B]\n')).toBe(2)
      expect(text(page('[title: A]\n+++\n\nlayout: cols\n[col1: B]\n', 2) as Node, 'layout')).toBe(
        'content',
      )
      expect(two('[title: A]\n+++\n\nlayout: cols\nHello\n+++\n')).toBe(3)
      expect(two('+++\n\n+++\n')).toBe(2)
      expect(two('```\n---\nlayout: cols\n---\n```\n')).toBe(1)
    })

    it('LANG-020, LANG-004: duplicate YAML keys invalidate that block and are diagnosed', () => {
      const src = '[title: A]\n+++\n---\nlayout: cover\nlayout: section\n---\n'
      expect(text(page(src, 2) as Node, 'layout')).toBe('content')
      expect(codes(src)).toEqual(['duplicate-setting'])
    })

    it('LANG-020: a key a page can set but nothing applies per page yet is said, not taken silently', () => {
      expect(codes('[title: A]\n+++\n---\ntheme: paper\n---\n')).toEqual(['setting-not-applied'])
    })

    it('LANG-002, LANG-020: paginate is true or false, for the deck and for a page; else it is said', () => {
      expect(
        codes('===\npaginate: true\n===\n[title: A]\n+++\n---\npaginate: false\n---\n'),
      ).toEqual([])
      expect(codes('===\npaginate: yes\n===\n[title: A]\n')).toEqual(['bad-value'])
      expect(codes('[title: A]\n+++\n---\npaginate: 1\n---\n')).toEqual(['bad-value'])
    })
  })

  describe('the values in a settings block (LANG-021)', () => {
    const settings = (body: string) => readText(`===\n${body}\n===\n[title: A]\n`)

    it('LANG-021: values are strings, plain or quoted, with comments after them', () => {
      const { settings: read, findings } = settings(
        [
          'title: "Echoes: a talk # 1"',
          "theme: 'it''s'",
          'size: 16:9 # the screen',
          '# a YAML comment',
          '# a memo',
          'lang: ja',
        ].join('\n'),
      )
      expect(findings).toEqual([])
      expect(read).toEqual({ title: 'Echoes: a talk # 1', theme: "it's", size: '16:9', lang: 'ja' })
      expect(settings('title: "a\\"b\\\\c\\n"').settings.title).toBe('a"b\\c\n')
      expect(settings('title: 日本語の題').settings.title).toBe('日本語の題')
    })

    it('LANG-021: valid YAML values follow the setting schema; invalid blocks are diagnosed atomically', () => {
      expect(settings('title: |\n  First\n  Second').settings.title).toBe('First\nSecond\n')
      expect(settings('title: &a x').settings.title).toBe('x')
      expect(settings('paginate: TRUE').settings.paginate).toBe('true')
      expect(settings('title: [a, b]').findings.map((f) => f.code)).toContain('bad-value')
      for (const body of ['title: "open', 'title: x\n  nested: y', 'title: x\n- item']) {
        const { findings, settings: read } = settings(body)
        expect(
          findings.map((f) => f.code),
          body,
        ).toContain('bad-yaml')
        expect(read.name, body).toBeUndefined()
      }
      expect(settings('name:Talk').findings.map((f) => f.code)).toEqual(['bad-yaml'])
    })
  })

  it('LANG-003, LANG-020: +++ starts a page; its id, class and layout are in its settings block', () => {
    const page = pages(readText(slides).tree)[1]
    expect(text(page as Node, 'id')).toBe('cmp')
    expect(text(page as Node, 'class')).toBe('wide')
    expect(text(page as Node, 'layout')).toBe('content')
    expect(text(page as Node, 'name')).toBeUndefined()
  })

  it("LANG-003: words after --- make the line the page's text, not a page of its own", () => {
    for (const old of ['--- layout=cover', '--- #intro .wide', '--- intro']) {
      const { tree } = readText(`+++

[title: A]
${old}\n[title: B]\n`)
      expect(pages(tree)).toHaveLength(1)
      const page = pages(tree)[0] as Node
      expect(text(page, 'layout')).toBe('content')
      expect(text(page, 'id')).toBeUndefined()
    }
  })

  it('LANG-003, LANG-011: --- inside a complete box is shown as written, neither a rule nor a page', () => {
    const { tree, findings } = read('[box x=10% y=30% w=80% h=50%:\n  above\n\n  ---\n\n  below\n]')
    expect(pages(tree)).toHaveLength(1)
    expect(boxes(tree)).toHaveLength(1)
    expect(nodes(boxes(tree)[0] as Node).map((n) => n.head)).toEqual(['p', 'p', 'p'])
    expect(textOf(tree)).toContain('above')
    expect(textOf(tree)).toContain('---')
    expect(textOf(tree)).toContain('below')
    expect(findings.map((f) => [f.code, f.level])).toEqual([['dashes-not-rule', 'warning']])
  })

  it('LANG-004: one-line and many-line boxes, tags, and nesting', () => {
    const { tree } = readWritten(
      doc(
        '[box #left .outline .wide x=4% y=23% style="gap: 24px":\n[box .card:\n## A\n]\n[fig h=45%: ![f](f.png)]\n]',
      ),
    )
    const [outer] = boxes(tree)
    expect(outer?.attrs).toEqual([
      ['id', { type: 'word', value: 'left' }],
      ['class', { type: 'string', value: 'outline wide' }],
      ['x', pct(4)],
      ['y', pct(23)],
      ['style', { type: 'string', value: 'gap: 24px' }],
    ])
    const inner = outer ? nodes(outer).filter(isContainer) : []
    expect(inner.map((k) => text(k, 'name') ?? text(k, 'class'))).toEqual(['card', 'fig'])
    expect(inner[1] && attr(inner[1], 'h')).toEqual(pct(45))
  })

  it('LANG-006: brackets that are not tags stay text', () => {
    const cases = [
      '[1] A. Author, Title, 2024.',
      '[ ] buy milk',
      '[0, 1) is the range',
      '[[Page name]]',
      '[TODO]',
      '[note this matters]',
      '[docs](https://example.com)',
    ]
    for (const line of cases) {
      const { tree } = read(line)
      expect(boxes(tree), line).toEqual([])
      expect(named(tree, 'TODO')).toEqual([])
    }
    expect(textOf(read('[1] A. Author\n[ ] buy milk').tree)).toContain('[1] A. Author')
    // The lines are bare text: one box in the page's flow (LANG-008).
    expect(bare(read('[1] A. Author\n[ ] buy milk').tree)).toHaveLength(1)
    expect(all(read('[docs](https://example.com)').tree, 'link').length).toBe(1)
  })

  it('custom colon tags have the same meaning on one line and many lines', () => {
    for (const source of ['[theorem: Content]', '[theorem:\nContent\n]']) {
      const { tree, findings } = readWritten(doc(source))
      expect(named(tree, 'theorem')).toHaveLength(1)
      expect(textOf(tree)).toContain('Content')
      expect(findings.map((finding) => finding.code)).not.toContain('name-without-colon')
    }
    const source = '[main:\n\\[theorem: literal]\n\n[docs](https://example.com)\n\n[0, 1)\n]'
    const { tree } = read(source)
    expect(named(tree, 'theorem')).toHaveLength(0)
    expect(textOf(tree)).toContain('[theorem: literal]')
    expect(all(tree, 'link')).toHaveLength(1)
    expect(textOf(tree)).toContain('[0, 1)')
  })

  it('LANG-006, LANG-008: a box with no closing ] holds the rest of its page, undrawn, and not the next', () => {
    const { tree } = read(
      '[box .tint x=60% y=70% w=30% h=20%:\nmemo\n\nback to the body\n+++\n\n[title: Next]',
    )
    expect(boxes(tree)).toEqual([])
    // What the unclosed box would hold is its content still: it never leaks into a bare-text box.
    expect(bare(tree)).toEqual([])
    expect(named(tree, 'main')).toEqual([])
    expect(named(tree, 'title').length).toBe(1)
  })

  it('LANG-013: an explicit body is read and stacked where its tag is written, not first', () => {
    const order = (source: string) => {
      const page = pages(read(source).tree).at(-1)
      return (page ? nodes(page) : []).map((k) => text(k, 'name') ?? text(k, 'id'))
    }
    // Blank lines are not text; a body with none comes last.
    expect(
      order('\n[label: K]\n\n[title: T]\n\n[main: Text.]\n[box #free x=1% y=1%: F]\n'),
    ).toEqual(['label', 'title', 'main', 'free'])
    expect(order('[box #back x=0 y=0: B]\n[main: Text.]\n[title: T]\n')).toEqual([
      'back',
      'main',
      'title',
    ])
    // Blank lines alone make no body (LANG-008).
    expect(order('[title: T]\n\n')).toEqual(['title'])
    // A koma written under the page without x or y goes in the page's own flow, at its place.
    expect(order('[title: T]\n[box .card: C]\n')).toEqual(['title', 'page'])
    expect(order('[title: T]\n[col: A]\n[col: B]\n')).toEqual(['title', 'page'])
  })

  it('LANG-006: a leading backslash keeps a line out of structure and lists', () => {
    const { tree } = read('\\[box x=1\n\\> 100 matches\n\\]')
    expect(boxes(tree)).toEqual([])
    expect(all(tree, 'quote')).toEqual([])
    expect(textOf(tree)).toContain('[box x=1')
    expect(textOf(tree)).toContain('> 100 matches')
  })

  it('LANG-008: blank lines between komas make no body; a written body is the only one', () => {
    const roles = (src: string) =>
      pages(readText(src).tree)[0]?.children.flatMap((k) =>
        typeof k === 'string' ? [] : [text(k, 'role') ?? ''],
      )
    expect(roles('+++\n\n[title: T]\n\n[main:\n[box: a]\nText\n]\n\n')).toEqual(['title', 'main'])
    expect(roles('+++\n\n[title: T]\n\n')).toEqual(['title'])
    // Bare text is one box in the page's flow, its paragraphs together; it makes no body.
    const loose = pages(readText('+++\n\n[title: T]\n\nOne\n\nTwo\n').tree)[0]
    const runs = loose ? bare(loose) : []
    expect(runs).toHaveLength(1)
    expect(runs[0]?.children).toHaveLength(2)
    expect(loose && nodes(loose).some((k) => text(k, 'role') === 'main')).toBe(false)
  })

  it('LANG-008: bare text is a box in the flow; tagged boxes may flow and x or y makes a box free', () => {
    const { tree } = read(
      '[title: T]\nlead text\n[box .card: a card]\n[box .tint x=60% y=70%: free]',
    )
    const page = pages(tree)[0]
    const top = page ? nodes(page) : []
    // A box with no x or y is held by the page itself, at its place (LANG-008, LANG-013).
    expect(top.map((k) => text(k, 'name') ?? text(k, 'class') ?? text(k, 'role'))).toEqual([
      'title',
      'page',
      'tint',
    ])
    // The bare text comes first in the flow, where it is written, then the card.
    const flow = named(tree, 'page')[0]
    const held = flow ? nodes(flow) : []
    expect(held.map((k) => k.generated ?? text(k, 'class'))).toEqual(['unplaced-text', 'card'])
    // The page is never written: no body comes of it, and nothing in source names it.
    expect(named(tree, 'main')).toEqual([])
    expect(flow?.src).toBeUndefined()
  })

  it('LANG-011: Japanese and numeric neighbours allow explicit emphasis while code stays text', () => {
    const marks = (line: string) => {
      const t = read(line).tree
      return ['em', 'strong', 's', 'math'].map((h) => all(t, h).length)
    }
    expect(marks('これは**重要**で、*ここ*も')).toEqual([1, 1, 0, 0])
    expect(marks('**「重要」**です')).toEqual([0, 1, 0, 0])
    expect(marks('2*3*4 = 24 and file_name_v2.csv')).toEqual([1, 0, 0, 0])
    expect(marks('東京~大阪 と ~~消す~~')).toEqual([0, 0, 1, 0])
    expect(marks('$5 と $10、$x$ と $y$')).toEqual([0, 0, 0, 2])
  })

  it('LANG-011: a newline in a paragraph is a line break; ; lines are hidden; # is a heading', () => {
    const { tree } = read('one\ntwo\n; only for me\n# Heading')
    expect(all(tree, 'br').length).toBe(1)
    expect(textOf(tree)).not.toContain('only for me')
    expect(pages(tree).length).toBe(1)
    expect(all(tree, 'h').length).toBe(1)
  })

  it('LANG-012: nothing inside a code fence or $$ is structure, and a fence closes on its own length', () => {
    const fence = '````md\n```\n[box x=1:\n]\n---\n# not a heading\n```\n````'
    const { tree, findings } = read(`[main:\n${fence}\n$$\n[x]\n---\n$$\nafter\n]`)
    expect(pages(tree).length).toBe(1)
    expect(boxes(tree)).toEqual([])
    const pre = all(tree, 'pre')[0]
    expect(pre && textOf(pre)).toBe('```\n[box x=1:\n]\n---\n# not a heading\n```')
    expect(all(tree, 'eq').length).toBe(1)
    expect(findings).toEqual([])
    expect(read('```\nx = 1\n---\n[title: Next]').findings.map((f) => f.code)).toEqual([
      'unclosed-fence',
    ])
  })
})

describe('tags of one-line boxes', () => {
  const box = (line: string) => all(read(line).tree, 'container').find((k) => k.src?.form === 'one')
  it('LANG-005: `:` ends the tag; without it, all-attribute tags have no content and other words make the line text', () => {
    const colon = box('[box .tint x=62% y=80%: Edit x=5 here]')
    expect(colon && [attr(colon, 'x'), textOf(colon)]).toEqual([pct(62), 'Edit x=5 here'])
    const named = box('[title: x=5 is the value]')
    expect(named && textOf(named)).toBe('x=5 is the value')
    const spaced = box('[box .tint x=1% : spaced]')
    expect(spaced && [attr(spaced, 'x'), textOf(spaced)]).toEqual([pct(1), 'spaced'])
    const bare = box('[col grow=3:]')
    expect(bare && [attr(bare, 'grow'), textOf(bare)]).toEqual([{ type: 'number', n: 3 }, ''])
    // Content needs its colon: without one, the line is text and the known name is reported.
    for (const line of ['[title x=7 is the value]', '[title Koma]', '[box .tint x=1% Text]']) {
      const { tree, findings } = read(line)
      expect(
        all(tree, 'container').some(
          (k) => !['page', 'flow'].includes(text(k, 'role') ?? '') && text(k, 'name'),
        ),
      ).toBe(false)
      expect(findings.map((f) => f.code)).toContain('missing-colon')
    }
    // An unknown name stays text quietly; it is not a misspelt element.
    expect(read('[TODO later]').findings.map((f) => f.code)).not.toContain('missing-colon')
  })

  it('LANG-005: adding attributes to a one-line box with content writes the `:` too', () => {
    const src = doc('[title: Koma]')
    const title = all(readText(src).tree, 'container').find((k) => text(k, 'name') === 'title')
    const change = title && setAttrs(src, title, { y: pct(30) })
    const after = change ? applyChange(src, change) : src
    expect(after.split('\n').at(-1)).toBe('[title y=30%: Koma]')
    const again = all(readText(after).tree, 'container').find((k) => text(k, 'name') === 'title')
    expect(again && [attr(again, 'y'), textOf(again)]).toEqual([pct(30), 'Koma'])
  })

  it('LANG-007: one bracket is one box; a second use of a slot is kept apart and reported', () => {
    const { tree, findings } = read('[title #first: A]\n[title #second: B]')
    const titles = all(tree, 'container').filter((k) => text(k, 'name') === 'title')
    expect(titles.map((k) => [text(k, 'id'), textOf(k)])).toEqual([
      ['first', 'A'],
      ['second', 'B'],
    ])
    expect(findings.map((f) => [f.code, f.detail])).toEqual([['duplicate-slot', 'title']])
  })
})

describe('units', () => {
  const free = (tag: string) => {
    const { tree, findings } = readWritten(`+++

[${tag}: A]\n`)
    return { box: boxes(tree)[0], codes: findings.map((f) => [f.code, f.detail]) }
  }

  it('LANG-004: a place and a size are written in % or px; 0 needs no unit', () => {
    const { box, codes } = free('box x=10% y=0 w=240px h=25.5%')
    expect(codes).toEqual([])
    expect(box && [attr(box, 'x'), attr(box, 'y'), attr(box, 'w'), attr(box, 'h')]).toEqual([
      pct(10),
      pct(0),
      { type: 'length', n: 240, unit: 'px' },
      pct(25.5),
    ])
  })

  it('LANG-004: a number with no unit, or a unit not taken, is left out and said; the text stays', () => {
    const src = '+++\n\n[box x=10 y=20mm w=30%: A]\n'
    const { tree, findings } = readText(src)
    expect(findings.map((f) => [f.code, f.detail])).toEqual([
      ['missing-unit', 'x'],
      ['bad-unit', 'y'],
    ])
    const box = boxes(tree)[0]
    expect(box && [attr(box, 'x'), attr(box, 'y'), attr(box, 'w')]).toEqual([
      undefined,
      undefined,
      pct(30),
    ])
    // Not free without its place, so it goes to the body; the file is not changed by reading it.
    expect(box && text(box, 'role')).toBeUndefined()
  })

  it('LANG-004: a koma whose length is wrong is still a koma, and says so', () => {
    for (const tag of ['thing x=10', 'thing x=10em']) {
      const { tree, findings } = readWritten(`+++

[${tag}: A]\n`)
      expect(
        findings.map((f) => f.code),
        tag,
      ).not.toContain('name-without-colon')
      expect(
        boxes(tree).map((k) => text(k, 'name')),
        tag,
      ).toEqual(['thing'])
    }
  })

  it('LANG-004: quoted lengths have the same validation as unquoted lengths', () => {
    expect(free('box x="10": B').codes).toEqual([['missing-unit', 'x']])
    expect(free('box w="10px": B').codes).toEqual([])
    expect(free('box w="40%": B').codes).toEqual([])
    expect(free('box x=-5% y=10%').codes).toEqual([])
  })

  it('LANG-004: a gap is a look, written in style; a size of 0 is said', () => {
    expect(free('box style="gap: 24px"').codes).toEqual([])
    expect(free('box gap=24px').codes).toEqual([['presentation-attribute', 'gap']])
    expect(free('box x=10% w=0').codes).toEqual([['zero-size', 'w']])
  })

  it('LANG-004, LANG-014: a moved koma keeps the unit each value had, and a new value takes %', () => {
    const src = '+++\n\n[box x=10% y=96px: A]\n'
    const box = boxes(readText(src).tree)[0]
    const change =
      box &&
      setAttrs(src, box, { x: pct(12.34), y: { type: 'length', n: 120, unit: 'px' }, w: pct(30) })
    expect(change && applyChange(src, change)).toBe('+++\n\n[box x=12.3% y=120px w=30%: A]\n')
    const missing = '+++\n\n[box x=10 y=5%: A]\n'
    const loose = boxes(readText(missing).tree)[0]
    const fixed = loose && setAttrs(missing, loose, { x: pct(15) })
    expect(fixed && applyChange(missing, fixed)).toBe('+++\n\n[box x=15% y=5%: A]\n')
  })
})

describe('edits rewrite only what they touch', () => {
  const lines = (s: string) => s.split('\n')
  const changed = (a: string, b: string) =>
    lines(a)
      .map((l, i) => [i + 1, l, lines(b)[i]] as const)
      .filter(([, x, y]) => x !== y)
      .map(([n]) => n)

  it('LANG-014: moving a box changes only its tag; content, comments and other lines stay', () => {
    const { tree } = readText(slides)
    const note = all(tree, 'container').find((k) => text(k, 'class') === 'tint')
    if (!note) throw new Error('no note')
    const change = setAttrs(slides, note, { x: pct(40.5), y: pct(60) })
    if (!change) throw new Error('no change')
    const after = applyChange(slides, change)
    const line = lines(slides).findIndex((value) => value.startsWith('[box .tint x='))
    expect(changed(slides, after)).toEqual([line + 1])
    expect(lines(after)[line]).toBe('[box .tint x=40.5% y=60% w=33% h=15%: Edit **either** side]')
    const col = named(tree, 'col')[0]
    const weighed =
      col &&
      setAttrs(slides, col, { weight: { type: 'number', n: 1 }, z: { type: 'number', n: 2 } })
    const colLine = lines(slides).findIndex((value) => value.startsWith('[col'))
    expect(weighed && lines(applyChange(slides, weighed))[colLine]).toBe('[col z=2 weight=1:')
  })

  it('LANG-015: write, move, change text from outside, move again, save and reread: nothing else changes', () => {
    const memo = (src: string) =>
      all(readText(src).tree, 'container').find((k) => text(k, 'id') === 'memo')
    let src = doc(
      '[title: Results]\n[box #memo .tint x=60% y=70% w=30% h=20%:\nkeep this *as written*\n]\n[box #fig x=5% y=30% w=50% h=60%:\n![chart](chart.png)\n]\n\n+++\n\n[title: Next]\n; a note\n[main: body text]',
    )
    const original = src
    const first = memo(src)
    const move1 = first && setAttrs(src, first, { x: pct(55) })
    if (!move1) throw new Error('no move')
    src = applyChange(src, move1)
    // An outside edit (an AI, another editor) rewrites the text of the other box and adds a line above.
    src = `${src.replace('![chart](chart.png)', '![chart](chart-v2.png)')}`.replace(
      '[title: Results]',
      '[title: Results]\n[main: added lead]',
    )
    const second = memo(src)
    const move2 = second && setAttrs(src, second, { y: pct(65) })
    if (!move2) throw new Error('no second move')
    src = applyChange(src, move2)
    const reread = readText(src)
    expect(reread.findings).toEqual([])
    const expected = original
      .replace('[box #memo .tint x=60% y=70%', '[box #memo .tint x=55% y=65%')
      .replace('![chart](chart.png)', '![chart](chart-v2.png)')
      .replace('[title: Results]', '[title: Results]\n[main: added lead]')
    expect(src).toBe(expected)
    const again = memo(src)
    expect(again && [attr(again, 'x'), attr(again, 'y')]).toEqual([pct(55), pct(65)])
  })
})

describe('layout', () => {
  const page = (src: string) => {
    const r = readText(src)
    return { page: pages(r.tree)[0], findings: r.findings }
  }
  const rect = (k: Node | undefined) => (k ? ['x', 'y', 'w', 'h'].map((key) => attr(k, key)) : [])
  const slot = (p: Node | undefined, name: string) =>
    p ? all(p, 'container').find((k) => text(k, 'name') === name) : undefined

  it('LANG-010: a content page defaults to one subtitle line and accepts explicit space for a longer sentence', () => {
    const one = page(doc('[title: T]\n[subtitle: M]\nText.')).page
    const two = page(
      '+++\n---\nlayout: content\n---\n[title: T]\n[subtitle h=9.63%: First sentence. Second sentence is kept in full.]\n[main y=32.41% h=55.56%:\nText.\n]',
    ).page
    expect(rect(slot(one, 'subtitle'))).toEqual([pct(5), pct(18.43), pct(90), pct(5)])
    expect(rect(slot(two, 'subtitle'))).toEqual([pct(5), pct(18.43), pct(90), pct(9.63)])
    expect(rect(slot(two, 'main'))).toEqual([pct(5), pct(32.41), pct(90), pct(55.56)])
    // The title and label are where they are on every content page.
    expect(rect(slot(two, 'title'))).toEqual(rect(slot(one, 'title')))
  })

  it('LANG-010: without a layout a page is content, and adding text never moves the title', () => {
    const bare = page(doc('[title: Koma]')).page
    const more = page(doc('[title: Koma]\n[main: one more line]')).page
    expect(bare && text(bare, 'layout')).toBe('content')
    expect(rect(slot(bare, 'title'))).toEqual([pct(5), pct(9.17), pct(90), pct(7.78)])
    expect(rect(slot(more, 'title'))).toEqual(rect(slot(bare, 'title')))
    expect(rect(slot(more, 'main'))).toEqual([pct(5), pct(27.78), pct(90), pct(60.19)])
  })

  it('LANG-010: layout picks the places; a slot that writes its own y keeps it', () => {
    const { page: cover } = page(
      '+++\n---\nlayout: cover\n---\n[title: Koma]\n[subtitle y=60%: Below]',
    )
    expect(rect(slot(cover, 'title'))).toEqual([pct(8), pct(25), pct(84), pct(22)])
    expect(rect(slot(cover, 'subtitle'))).toEqual([pct(8), pct(60), pct(84), pct(12)])
  })

  it('LANG-010, LANG-023: there is no cols layout or numbered col slot; cols in the body split it', () => {
    expect(page('+++\n---\nlayout: cols\n---\n[title: A]').findings.map((f) => f.code)).toEqual([
      'unknown-layout',
    ])
    const { page: p } = page(
      doc('[title: Two]\n[main:\nlead\n[col weight=3: left]\n[col weight=2: right]\n]'),
    )
    const body = slot(p, 'main')
    const split = body
      ? nodes(body)
          .filter(isContainer)
          .find((k) => text(k, 'role') === 'split')
      : undefined
    expect(split && [text(split, 'role'), nodes(split).map((k) => text(k, 'name'))]).toEqual([
      'split',
      ['col', 'col'],
    ])
    expect(rect(slot(p, 'title'))).toEqual([pct(5), pct(9.17), pct(90), pct(7.78)])
    // An old numbered col keeps its source element but cannot be drawn without a definition (LANG-006).
    const source = doc('[col1: left]')
    const old = pages(readWritten(source).tree)[0]
    expect(old && textOf(old)).toContain('left')
    expect(old && named(old, 'col1')).toHaveLength(1)
    expect(readText(source).findings.some((finding) => finding.code === 'unknown-tag')).toBe(true)
  })

  it('LANG-010: an unknown layout or a slot it lacks is reported, and still shown', () => {
    const odd = page('+++\n---\nlayout: zigzag\n---\n[title: A]')
    expect(odd.findings.map((f) => f.code)).toEqual(['unknown-layout'])
    expect(odd.page && text(odd.page, 'layout')).toBe('content')
    const lack = page('+++\n---\nlayout: section\n---\n[main: A]')
    expect(lack.findings.map((f) => f.code)).toEqual(['slot-not-in-layout'])
    expect(rect(slot(lack.page, 'main'))).toEqual([pct(30), pct(30), pct(40), pct(40)])
  })

  it('LANG-007, LANG-010: a cover has a subtitle, authors, affiliations and a date, stacked with no room kept for those not written', () => {
    const full = page(
      '+++\n---\nlayout: cover\n---\n[title: T]\n[subtitle: S]\n[authors: A, B]\n[affiliations: X]\n[date: 2026-11-02]',
    )
    expect(full.findings).toEqual([])
    expect(rect(slot(full.page, 'subtitle'))).toEqual([pct(8), pct(48), pct(84), pct(12)])
    expect(rect(slot(full.page, 'authors'))).toEqual([pct(8), pct(72), pct(84), pct(5)])
    expect(rect(slot(full.page, 'affiliations'))).toEqual([pct(8), pct(77), pct(84), pct(6.5)])
    expect(rect(slot(full.page, 'date'))).toEqual([pct(8), pct(84.5), pct(84), pct(4.5)])
    // Without a subtitle the authors keep their place; without affiliations the date moves up.
    const some = page('+++\n---\nlayout: cover\n---\n[title: T]\n[authors: A]\n[date: D]')
    expect(slot(some.page, 'subtitle')).toBeUndefined()
    expect(rect(slot(some.page, 'authors'))).toEqual([pct(8), pct(72), pct(84), pct(5)])
    expect(rect(slot(some.page, 'date'))).toEqual([pct(8), pct(78), pct(84), pct(4.5)])
  })

  it('LANG-007: subtitle is a slot of every layout; a name no layout has is an unknown tag like any other', () => {
    const { page: p, findings } = page('+++\n\n[title: T]\n[subtitle: S]\n[main: Text.]')
    expect(findings).toEqual([])
    expect(text(slot(p, 'subtitle') as Node, 'role')).toBe('subtitle')
    expect(rect(slot(p, 'subtitle'))).toEqual([pct(5), pct(18.43), pct(90), pct(5)])
    // A name that is no tag is reported as one, whatever it is; nothing is suggested in its place.
    for (const name of ['headline', 'zigzag']) {
      const unknown = page(`+++\n\n[${name}: M]\n[title: T]`)
      expect(
        unknown.findings.filter((f) => f.code === 'unknown-tag').map((f) => [f.code, f.detail]),
      ).toEqual([['unknown-tag', name]])
    }
  })

  it('LANG-010: a section page has a label, a title and a subtitle under it', () => {
    const { page: p, findings } = page(
      '+++\n---\nlayout: section\n---\n[label: K]\n[title: A]\n[subtitle: B]',
    )
    expect(findings).toEqual([])
    expect(rect(slot(p, 'subtitle'))).toEqual([pct(8), pct(62), pct(84), pct(12)])
  })
})

describe('tables in Koma text', () => {
  it('LANG-011: the row above the delimiter is the head, cells take their alignment, and short rows are filled', () => {
    const { tree } = read('| Name | Score |\n| :--- | ---: |\n| a | 1 |\n| b |')
    const table = all(tree, 'table')[0]
    expect(table && printNode(table).replace(/\n\s*/g, ' ')).toBe(
      '[table [tr head=true [th align=left "Name"] [th align=right "Score"]] [tr [td align=left "a"] [td align=right "1"]] [tr [td align=left "b"] [td align=right]]]',
    )
  })

  // The blocks are found as GFM finds them (4.10), as the Markdown reader does: a head row with a
  // pipe, then a delimiter row with as many cells; rows go on to a blank line or another block.
  const rows = (src: string) =>
    all(read(src).tree, 'tr').map((tr) => nodes(tr).map((cell) => cell.head))

  it('LANG-011: rows need no pipes at their ends, and a row with no pipe at all is still a row', () => {
    expect(rows('a | b\n- | -\nc | d\nlast')).toEqual([
      ['th', 'th'],
      ['td', 'td'],
      ['td', 'td'],
    ])
  })

  it('LANG-011: lines of pipes with no delimiter row are a paragraph, not a table', () => {
    const { tree } = read('| a | b |\n| c | d |')
    expect(all(tree, 'table')).toEqual([])
    expect(all(tree, 'p').length).toBe(1)
  })

  it('TBL-006: a pipe written `\\|` in a cell is a pipe in its code too, and TeX keeps `\\|`', () => {
    const { tree } = read('| `a \\| b` | $\\|x\\|$ |\n| - | - |')
    expect(all(tree, 'code').map(textOf)).toEqual(['a | b'])
    expect(all(tree, 'math').map(textOf)).toEqual(['\\|x\\|'])
  })

  it('LANG-011: a delimiter row with another number of cells than the head makes no table', () => {
    expect(all(read('| a | b |\n| --- |\n| c | d |').tree, 'table')).toEqual([])
  })

  it('LANG-011: a table ends at a blank line or another block, and may follow a paragraph', () => {
    const { tree } = read('Before\n| a |\n| - |\n| b |\n# After\n\nfree')
    const holder = [tree, ...all(tree, 'container')].find((n) =>
      nodes(n).some((c) => c.head === 'table'),
    )
    expect(holder && nodes(holder).map((n) => n.head)).toEqual(['p', 'table', 'h', 'p'])
    expect(rows('| a |\n| - |\n| b |\n\nc | d')).toEqual([['th'], ['td']])
  })
})

describe('an attribute written twice (LANG-004)', () => {
  const page = (tag: string) => `+++

[${tag}: Hi]\n`
  const komaOf = (src: string) => {
    let found: Node | undefined
    walk(readText(src).tree, (k) => {
      if (!found && k.head === 'container' && k.src && text(k, 'role') !== 'page') found = k
      return undefined
    })
    if (!found) throw new Error('no koma')
    return found
  }
  const set = (src: string, updates: Parameters<typeof setAttrs>[2]) => {
    const change = setAttrs(src, komaOf(src), updates)
    return change ? applyChange(src, change) : src
  }

  it('LANG-004: an id or class is read back as it was set, written as `#id` or `.class` only when it reads back so', () => {
    const tags = ['box #x', 'box', 'box id=x', 'box .red', 'box #x id=y class=blue']
    for (const tag of tags) {
      for (const id of ['plain', 'a.b', 'hello world', '', '日本-1', 'a"b']) {
        const out = set(page(tag), { id: str(id) })
        const koma = komaOf(out)
        expect(text(koma, 'id'), `${tag} id=${id}: ${out}`).toBe(id)
        expect(textOf(koma), out).toBe('Hi')
        // Nothing new is reported; a clash the write takes away may go.
        const before = readText(page(tag)).findings.map((f) => `${f.code} ${f.detail}`)
        for (const f of readText(out).findings)
          expect(before, out).toContain(`${f.code} ${f.detail}`)
      }
      for (const classes of ['a b', 'a.b', 'big']) {
        const out = set(page(tag), { class: str(classes) })
        expect(text(komaOf(out), 'class'), `${tag} class=${classes}: ${out}`).toBe(classes)
        expect(textOf(komaOf(out)), out).toBe('Hi')
      }
    }
    // Shorthand where it reads back: the common case stays short.
    expect(set(page('box #x'), { id: str('y') })).toBe(page('box #y'))
    expect(set(page('box'), { class: str('a b') })).toBe(page('box .a .b'))
    expect(set(page('box #x'), { id: str('a.b') })).toBe(page('box id="a.b"'))
  })

  it('LANG-004: `#id` and `.class` count before `id=` and `class=`; both stay, and the clash is reported', () => {
    const src = page('box #a .red id=b class=blue')
    const koma = komaOf(src)
    expect([text(koma, 'id'), text(koma, 'class')]).toEqual(['a', 'red'])
    expect(koma.attrs.filter(([key]) => key === 'id').length).toBe(2)
    expect(readText(src).findings.map((f) => [f.level, f.code, f.detail])).toEqual([
      ['warning', 'duplicate-attribute', 'id'],
      ['warning', 'duplicate-attribute', 'class'],
    ])
  })

  it('LANG-004: the first of two explicit values counts', () => {
    expect(text(komaOf(page('box id=b id=c')), 'id')).toBe('b')
  })

  it('LANG-014: a new value is written where the value that counts is, as it is spelled', () => {
    expect(set(page('box #a .red id=b class=blue'), { id: word('c') })).toBe(
      page('box #c .red id=b class=blue'),
    )
    expect(set(page('box #a .red id=b class=blue'), { class: str('green big') })).toBe(
      page('box #a .green .big id=b class=blue'),
    )
    expect(set(page('box id=b id=c'), { id: word('d') })).toBe(page('box id=d id=c'))
  })

  it('LANG-014: taking an attribute out takes every place it is written, so none counts after', () => {
    const noId = set(page('box #a .red id=b class=blue'), { id: null })
    expect(noId).toBe(page('box .red class=blue'))
    expect(text(komaOf(noId), 'id')).toBeUndefined()
    const noClass = set(page('box #a .red id=b class=blue'), { class: null })
    expect(noClass).toBe(page('box #a id=b'))
    expect(text(komaOf(noClass), 'class')).toBeUndefined()
  })
})

describe('reading, then resolving (ADR-0020)', () => {
  const src = '+++\n\n[title: A]\n\n+++\n---\nlayout: nope\n---\n[title: B]\n'

  it('LANG-010: reading leaves the layout as written; resolving places the slots and reports', () => {
    const read = readWritten(src)
    const [first, second] = nodes(read.tree)
    expect([text(first ?? read.tree, 'layout'), text(second ?? read.tree, 'layout')]).toEqual([
      undefined,
      'nope',
    ])
    expect(read.findings.map((f) => f.code)).toEqual([])
    const resolved = resolve(readWritten(src))
    expect(text(nodes(resolved.tree)[0] ?? resolved.tree, 'layout')).toBe('content')
    expect(resolved.findings.map((f) => f.code)).toEqual(['unknown-layout'])
  })

  it('LANG-015: reading then resolving is what readText gives', () => {
    expect(resolve(readWritten(src))).toEqual(readText(src))
  })
})

describe('LANG-006: a name-only line gets a finding only when the name is known', () => {
  const said = (findings: { code: string }[]) =>
    findings.filter((f) => f.code === 'name-without-colon').length

  it('says nothing about a name no tag or frame has, and draws it as text', () => {
    for (const name of ['AM1', 'TODO', '1', 'NOTE', 'notes']) {
      const { tree, findings } = read(`[${name}]`)
      expect(said(findings), name).toBe(0)
      expect(textOf(tree), name).toContain(`[${name}]`)
    }
    const inside = read('[subtitle:\n  [AM1] Gate A\n  [AM1]\n]')
    expect(said(inside.findings)).toBe(0)
    expect(textOf(inside.tree)).toContain('[AM1]')
  })

  it('says a known tag written alone, which likely left out its colon', () => {
    for (const name of ['title', 'box', 'col', 'subtitle']) {
      const { tree, findings } = read(`[${name}]`)
      expect(said(findings), name).toBe(1)
      expect(textOf(tree), name).toContain(`[${name}]`)
    }
  })

  it('keeps a definition-list term written as a bracketed name as text, unsaid', () => {
    const { tree, findings } = read('[AM1]\n: Amplitude modulation')
    expect(said(findings)).toBe(0)
    expect(all(tree, 'dt').map((dt) => textOf(dt))).toEqual(['[AM1]'])
  })

  it("says a name the theme defines: one of its tags or one of its layouts' frames", () => {
    const layouts = { split: { left: [5, 20, 40, 70], right: [55, 20, 40, 70] } } as const
    const tags = { 'proof-box': { extends: 'box' } }
    for (const name of ['left', 'right', 'proof-box'])
      expect(said(readText(doc(`[${name}]`), layouts, tags).findings), name).toBe(1)
    expect(said(readText(doc('[AM1]'), layouts, tags).findings)).toBe(0)
    // Without the theme, the same names are text with nothing to say.
    expect(said(read('[left]').findings)).toBe(0)
  })

  it('leaves an element-shaped line without its colon to missing-colon', () => {
    for (const line of ['[AM1.card]', '[box x=5%]', '[title Koma]'])
      expect(
        read(line).findings.map((f) => f.code),
        line,
      ).toContain('missing-colon')
  })
})
