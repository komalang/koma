import { describe, expect, it } from 'vitest'
import { applyChanges, formatKoma } from '../format'
import { fixIsSafe } from '../format/fix-safety'
import { readText } from '../text'
import { isElement, type Node, nodes, text, walk } from '../tree'
import { meaningApartFromOrder } from './meaning'

const codes = (src: string) => readText(src).findings.map((f) => [f.code, f.level, f.detail])
const formatted = (src: string) => applyChanges(src, formatKoma(src).changes)

/** The first figure in a text, at any depth. */
function figure(src: string): Node {
  let found: Node | undefined
  walk(readText(src).tree, (n) => {
    if (!found && isElement(n) && text(n, 'name') === 'figure') found = n
  })
  if (!found) throw Error(`no figure in ${src}`)
  return found
}

/** A figure's drawn parts: its picture's source and alt, and its caption's text. */
function parts(n: Node) {
  const image = nodes(n).find((child) => child.generated === 'figure-image')
  const caption = nodes(n)
    .filter((child) => child.generated !== 'figure-image')
    .map((child) => JSON.stringify(child.children))
  return {
    src: image && text(image, 'src'),
    alt: image && text(image, 'alt'),
    crop: text(n, 'crop'),
    caption,
  }
}

/** The text with the fix of each finding with `code` made. */
function fixed(src: string, code: string): string {
  const fixes = readText(src)
    .findings.flatMap((f) => (f.code === code && f.fix ? [f.fix] : []))
    .sort((a, b) => b.from - a.from)
  let out = src
  for (const fix of fixes) out = out.slice(0, fix.from) + fix.insert + out.slice(fix.to)
  return out
}

describe('LANG-034: a figure holds what it shows and its caption; the picture is an [image]', () => {
  it('LANG-034: a figure reads its [image] as its picture and the rest as its caption', () => {
    const src =
      '[figure #decay x=10% w=40%:\n  [image src="assets/decay.svg" alt="Three rooms" crop=(0, 0, 10%, 0):]\n  Level after the *pop*\n]\n'
    const n = figure(src)
    expect(parts(n)).toEqual({
      src: 'assets/decay.svg',
      alt: 'Three rooms',
      crop: '0 0 10% 0',
      caption: [expect.stringContaining('Level after the ')],
    })
    expect(text(n, 'id')).toBe('decay')
    // Where the [image] is written is kept, for the edits of its src, alt and crop.
    expect(n.picture && src.slice(n.picture.from, n.picture.to)).toBe(
      '[image src="assets/decay.svg" alt="Three rooms" crop=(0, 0, 10%, 0):]',
    )
    expect(codes(src)).toEqual([])
  })

  it('LANG-034: a caption is one run of text, before or after what is shown', () => {
    for (const src of [
      '[figure:\n  Before\n\n  - one\n  - two\n  [image src="a.svg":]\n]\n',
      '[figure:\n  [image src="a.svg":]\n  After\n\n  $$\n  x\n  $$\n]\n',
      // A run between two pictures is one run too.
      '[figure:\n  [image src="a.svg":]\n  Between\n  [image src="b.svg":]\n]\n',
    ]) {
      expect(codes(src), src).toEqual([])
      expect(parts(figure(src)).caption.length, src).toBeGreaterThan(0)
    }
  })

  it('LANG-034: a caption written on both sides of what is shown is held with its figure and said', () => {
    const src = '[figure:\n  Before\n  [image src="a.svg":]\n  after\n]\n'
    expect(codes(src)).toEqual([['figure-caption-split', 'error', undefined]])
    expect(() => figure(src)).toThrow()
    expect(formatted(src)).toBe(src)
    expect(fixIsSafe('figure-caption-split')).toBe(false)
    // The fix writes the caption after what is shown, the parts as paragraphs.
    const fix = fixed(src, 'figure-caption-split')
    expect(fix).toBe('[figure:\n  [image src="a.svg":]\n  Before\n\n  after\n]\n')
    expect(codes(fix)).toEqual([])
    expect(parts(figure(fix)).caption).toHaveLength(2)
    // Line endings and what the figure shows stay as written.
    const crlf = '[figure:\r\n  One\r\n  [math:\r\n    x\r\n  ]\r\n  Two\r\n]\r\n'
    expect(fixed(crlf, 'figure-caption-split')).toBe(
      '[figure:\r\n  [math:\r\n    x\r\n  ]\r\n  One\r\n\r\n  Two\r\n]\r\n',
    )
  })

  it('LANG-034, FP-029: a split caption begun on the opening line has no fix and says where it starts', () => {
    const src = '[figure: Before\n  [image src="a.svg":]\n  After\n]\n'
    expect(codes(src)).toEqual([['figure-caption-split', 'error', 'opening-line']])
    expect(readText(src).findings[0]?.fix).toBeUndefined()
    expect(() => figure(src)).toThrow()
    // Moved by hand as the words say, the figure is drawn with both parts of its caption.
    const moved = '[figure:\n  [image src="a.svg":]\n  Before\n  After\n]\n'
    expect(codes(moved)).toEqual([])
    expect(parts(figure(moved)).caption.join('')).toMatch(/Before.*After/)
    // Whatever the figure shows; a caption on lines of its own keeps its fix and no detail.
    expect(codes('[figure: One\n  [math:\n    x\n  ]\n  Two\n]\n')).toEqual([
      ['figure-caption-split', 'error', 'opening-line'],
    ])
    const closing = '[figure:\n  Before\n  [image src="a.svg":]\n  After]\n'
    expect(codes(closing)).toEqual([['figure-caption-split', 'error', undefined]])
  })

  it('LANG-034: an [image] alone draws as a figure with no caption', () => {
    const image = '[image x=10% w=20% src="assets/logo.svg" alt="":]\n'
    const old = '[figure x=10% w=20% src="assets/logo.svg" alt="":]\n'
    expect(figure(image).writtenAs).toBe('image')
    expect(parts(figure(image))).toEqual(parts(figure(old)))
    expect(meaningApartFromOrder(image)).toBe(meaningApartFromOrder(old))
    expect(codes(image)).toEqual([])
  })

  it('LANG-034: an image has no body: text written in it is kept, not drawn, and said', () => {
    const src = '[image src="a.svg": A plot]\n'
    expect(codes(src)).toEqual([['image-body', 'error', undefined]])
    expect(parts(figure(src)).caption).toEqual([])
    expect(fixIsSafe('image-body')).toBe(false)
    // The fix wraps it in a figure, the text as its caption.
    expect(fixed(src, 'image-body')).toBe('[figure:\n  [image src="a.svg":]\n  A plot\n]\n')
    expect(codes('[figure:\n  [image src="a.svg": oops]\n  Caption\n]\n')).toEqual([
      ['image-body', 'error', undefined],
    ])
  })

  it('LANG-034: another element in a figure is kept, not drawn, and said', () => {
    const src = '[figure:\n  [image src="a.svg":]\n  [box: Note]\n  Caption\n]\n'
    expect(codes(src)).toEqual([['figure-child-unsupported', 'error', 'box']])
    expect(
      nodes(figure(src)).some((child) => isElement(child) && text(child, 'name') === 'box'),
    ).toBe(false)
    expect(parts(figure(src)).caption).toHaveLength(1)
    expect(codes('[figure:\n  [diagram:\n    graph LR\n  ]\n  Caption\n]\n')).toEqual([])
  })

  it('LANG-034: an empty figure stays the placeholder of a new page', () => {
    expect(codes('[figure:]\n')).toEqual([])
    expect(formatted('[figure:]\n')).toBe('[figure:]\n')
  })
})

describe('LANG-034: figure holds [image] and caption; src/alt/crop belong on [image]', () => {
  it('LANG-034: [figure src=...] does not emit legacy-figure and formats without migration', () => {
    const src = '[figure src="a.png": Cap]\n'
    expect(codes(src)).toEqual([])
    expect(formatted(src)).toBe('[figure src="a.png":\n  Cap\n]\n')
  })
})

describe('LANG-035: each element reads its body one way', () => {
  it('LANG-035: math, code and diagram keep their body as written, brackets and ; included', () => {
    const src = '[code language=js:\n  [box: not an element]\n  ; not a comment\n  let a = $5\n]\n'
    const code = figureless(src, 'code')
    expect(code).toBe('[box: not an element]\n; not a comment\nlet a = $5')
    expect(codes(src)).toEqual([])
    const math = figureless('[math:\n  \\left[ x \\right]\n]\n', 'math')
    expect(math).toBe('\\left[ x \\right]')
  })

  it('LANG-035 LANG-003: a page break at column 0 ends any body', () => {
    for (const name of ['code', 'math', 'diagram', 'figure', 'box']) {
      const pages = readText(`[${name}:\n  a\n+++\n[title: Next]\n`).tree
      expect(nodes(pages).length, name).toBe(2)
    }
  })

  it('LANG-035: a figure holds elements, an image holds none, a box holds both', () => {
    const box = readText('[box:\n  Text\n  [box: Inner]\n]\n').tree
    let inner = 0
    walk(box, (n) => {
      if (isElement(n) && text(n, 'name') === undefined && n.src && n.children.length) inner++
    })
    expect(inner).toBeGreaterThan(1)
    expect(parts(figure('[image src="a.svg":\n  Text\n]\n')).caption).toEqual([])
  })

  it('LANG-035: CRLF and CR read as LF in every body', () => {
    for (const eol of ['\r\n', '\r']) {
      const src = `[code:${eol}  [a]${eol}]${eol}`
      expect(figureless(src, 'code')).toBe('[a]')
    }
  })
})

/** The raw body an element named `name` holds, as its reader keeps it. */
function figureless(src: string, name: string): string | undefined {
  let found: string | undefined
  walk(readText(src).tree, (n) => {
    if (found === undefined && isElement(n) && text(n, 'name') === name) {
      const content = nodes(n)[0]
      found = typeof content?.children[0] === 'string' ? content.children[0] : undefined
    }
  })
  return found
}

describe('LANG-034: what a figure does not use is said, and what it uses is the [image]’s', () => {
  it('LANG-034: src on a figure holding an [image] is said, and the [image]’s is drawn', () => {
    const src = '[figure src="old.svg":\n  [image src="new.svg":]\n  Caption\n]\n'
    expect(parts(figure(src)).src).toBe('new.svg')
    expect(codes(src)).toEqual([['figure-attribute-ignored', 'warning', 'src']])
  })

  it('LANG-034: an inner [image]’s id, step and place are said, not silently dropped', () => {
    const src = '[figure:\n  [image #pic x=10% step=2 src="a.svg":]\n  Caption\n]\n'
    expect(codes(src)).toEqual([
      ['figure-attribute-ignored', 'warning', 'id'],
      ['figure-attribute-ignored', 'warning', 'x'],
      ['figure-attribute-ignored', 'warning', 'step'],
    ])
  })
})

describe('LANG-034: captionEscapeAt covers every Koma element opener and comment line', () => {
  it('LANG-034: returns the indent before named, selector-only, quoted-name openers and ; comments', async () => {
    const { captionEscapeAt } = await import('./figure-checks')
    expect(captionEscapeAt('[box: text]')).toBe(0)
    expect(captionEscapeAt('  [image src="a.svg":]')).toBe(2)
    expect(captionEscapeAt('[#id: text]')).toBe(0)
    expect(captionEscapeAt('  [.class: text]')).toBe(2)
    expect(captionEscapeAt('[#id .class: text]')).toBe(0)
    expect(captionEscapeAt('["name": text]')).toBe(0)
    expect(captionEscapeAt('\t["quoted]name": text]')).toBe(1)
    expect(captionEscapeAt('; comment')).toBe(0)
    expect(captionEscapeAt('  ; comment')).toBe(2)
  })

  it('LANG-034: ignores non-tags, links, already-escaped lines and mid-line brackets', async () => {
    const { captionEscapeAt } = await import('./figure-checks')
    expect(captionEscapeAt('[1]')).toBeUndefined()
    expect(captionEscapeAt('[1:2]')).toBeUndefined()
    expect(captionEscapeAt('[#]')).toBeUndefined()
    expect(captionEscapeAt('[.]')).toBeUndefined()
    expect(captionEscapeAt('[a link](https://example.com)')).toBeUndefined()
    expect(captionEscapeAt('\\[#id: text]')).toBeUndefined()
    expect(captionEscapeAt('\\; comment')).toBeUndefined()
    expect(captionEscapeAt('Caption [#id: text]')).toBeUndefined()
  })
})
