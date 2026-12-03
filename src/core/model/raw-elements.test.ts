import { describe, expect, it } from 'vitest'
import { applyChanges, formatKoma } from '../lang/format'
import { nodes, text, textOf } from '../lang/tree'
import { buildDeck } from './deck'

const read = (source: string) => buildDeck(source, undefined)
const required = <T>(value: T | undefined | null): T => {
  if (value == null) throw new Error('Expected a node or source span')
  return value
}

describe('independent raw language elements', () => {
  it('draws raw TeX, code and Mermaid without parsing their content as Markdown', () => {
    const source =
      '[math: \\left[ x \\right]]\n[code language=python:\n  values = [1, 2]\n  print(values[0])\n  ]\n]\n[diagram:\n  graph LR\n  A[Start] --> B[End]\n]\n'
    const deck = read(source)
    expect(deck.findings.filter((f) => f.code === 'unknown-tag')).toEqual([])
    const body = required(nodes(required(deck.slides[0]).content.root)[0])
    const boxes = nodes(body)
    expect(boxes.map((b) => text(b, 'name'))).toEqual(['math', 'code', 'diagram'])
    const [math, code, diagram] = boxes.map((b) => nodes(b)[0])
    expect(math?.head).toBe('eq')
    expect(math && textOf(math)).toBe('\\left[ x \\right]')
    expect(code?.head).toBe('pre')
    expect(code && text(code, 'lang')).toBe('python')
    expect(code && textOf(code)).toBe('values = [1, 2]\nprint(values[0])\n]')
    expect(diagram?.head).toBe('pre')
    expect(diagram && text(diagram, 'lang')).toBe('mermaid')
    expect(diagram && textOf(diagram)).toBe('graph LR\nA[Start] --> B[End]')
  })

  it('preserves raw contents and source positions inside nested boxes and later pages', () => {
    const source =
      '[title: First]\r\n+++\r\n\r\n[box:\r\n  [code language=python:\r\n    x = [\r\n      1,\r\n    ]\r\n    # not a heading\r\n    ---\r\n  ]\r\n]\r\n'
    const deck = read(source)
    expect(deck.slides).toHaveLength(2)
    const second = required(deck.slides[1])
    const box = required(nodes(required(nodes(second.content.root)[0]))[0])
    const code = required(nodes(box)[0])
    const block = required(nodes(code)[0])
    expect(textOf(block)).toBe('x = [\n  1,\n]\n# not a heading\n---')
    expect(
      second.content.text.slice(required(code.src).body.from, required(code.src).body.to),
    ).toContain('    x = [')
  })

  it('does not swallow a following page when a raw element is unfinished', () => {
    const source = '[code:\n  unfinished\n+++\n\n[title: Next]\n[box:\n  after\n]\n'
    const deck = read(source)
    expect(deck.slides).toHaveLength(2)
    expect(deck.findings.some((finding) => finding.code === 'unclosed-element')).toBe(true)
  })

  it('does not absorb an unrelated following sibling when the raw element is unfinished', () => {
    const source = '[code:\n  unfinished\n[box:\n  after\n]\n'
    const deck = read(source)
    expect(deck.findings.some((finding) => finding.code === 'unclosed-element')).toBe(true)
    expect(JSON.stringify(deck.slides[0]?.content.root)).toContain('after')
  })

  it('keeps a following one-line sibling when a raw element is unfinished', () => {
    const source = '[code:\n  unfinished\n[title: Next]\n'
    const deck = read(source)
    expect(deck.findings.some((finding) => finding.code === 'unclosed-element')).toBe(true)
    expect(deck.slides[0]?.content.text).toBe(source)
    expect(JSON.stringify(required(deck.slides[0]).content.root)).toContain('Next')
  })

  it('keeps raw code meaning and its internal indentation through formatting', () => {
    const source = '[code language=python:\n  if True:\n      print("]")\n  ]\n]\n'
    const formatted = applyChanges(source, formatKoma(source).changes)
    const content = (input: string) => {
      const body = required(nodes(required(read(input).slides[0]).content.root)[0])
      return textOf(required(nodes(required(nodes(body)[0]))[0]))
    }
    expect(content(formatted)).toBe(content(source))
    expect(applyChanges(formatted, formatKoma(formatted).changes)).toBe(formatted)
  })
})
