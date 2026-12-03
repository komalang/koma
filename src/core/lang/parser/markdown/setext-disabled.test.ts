import { describe, expect, it } from 'vitest'
import { applyChanges, formatKoma } from '../../format'
import { meaning } from '../../semantics/meaning'
import { readText } from '../../text'
import { tokenize } from '../../tokens'
import { pages, text } from '../../tree'
import { parseBlocks } from './markdown'

describe('LANG-011: Markdown rules without Setext headings', () => {
  it.each(['===', '=====', '='])('keeps an equals underline %s as text', (mark) => {
    const source = `[main:\n  Alpha\n  ${mark}\n  Beta\n]\n`
    const blocks = parseBlocks(['Alpha', mark, 'Beta'])
    expect(blocks.map((block) => block.head)).toEqual(['p'])
    expect(JSON.stringify(blocks)).toContain(mark)
    const at = source.indexOf(mark)
    expect(
      tokenize(source)
        .filter((t) => t.from < at + mark.length && t.to > at)
        .every((t) => t.tag === 'text'),
    ).toBe(true)
    const formatted = applyChanges(source, formatKoma(source).changes)
    expect(meaning(formatted)).toBe(meaning(source))
    expect(applyChanges(formatted, formatKoma(formatted).changes)).toBe(formatted)
  })

  it.each(['---', '----', '- - -'])(
    'keeps %s as written, never a rule or a heading underline, and says so with a fix to ***',
    (mark) => {
      for (const gap of ['', '\n']) {
        const blocks = parseBlocks(`Alpha\n${gap}${mark}\nBeta`.split('\n'))
        expect(blocks.map((block) => block.head)).toEqual(gap ? ['p', 'p'] : ['p'])
        expect(JSON.stringify(blocks)).toContain(mark)
        const source = `[main:\n  Alpha\n${gap}  ${mark}\n  Beta\n]\n`
        const said = readText(source).findings.filter((f) => f.code === 'dashes-not-rule')
        expect(said).toHaveLength(1)
        expect(said[0]?.level).toBe('warning')
        const fixed = applyChanges(source, said[0]?.fix ? [said[0].fix] : [])
        expect(fixed).toBe(source.replace(mark, '***'))
        expect(JSON.stringify(readText(fixed).tree)).toContain('"hr"')
        const formatted = applyChanges(source, formatKoma(source).changes)
        expect(meaning(formatted)).toBe(meaning(source))
        expect(applyChanges(formatted, formatKoma(formatted).changes)).toBe(formatted)
      }
    },
  )

  it.each(['***', '___', '* * *', '_ _ _'])(
    'keeps %s as a horizontal rule without turning preceding text into a heading',
    (mark) => {
      for (const gap of ['', '\n']) {
        const blocks = parseBlocks(`Alpha\n${gap}${mark}\nBeta`.split('\n'))
        expect(blocks.map((block) => block.head)).toEqual(['p', 'hr', 'p'])
        const source = `[main:\n  Alpha\n${gap}  ${mark}\n  Beta\n]\n`
        const formatted = applyChanges(source, formatKoma(source).changes)
        expect(meaning(formatted)).toBe(meaning(source))
        expect(applyChanges(formatted, formatKoma(formatted).changes)).toBe(formatted)
      }
    },
  )

  it('keeps settings, page boundaries, table delimiters and fenced content distinct', () => {
    const source =
      '===\ntitle: Demo\n===\n[main:\n  | A | B |\n  | --- | --- |\n  | 1 | 2 |\n\n  ```text\n  ---\n  ===\n  ```\n]\n+++\n\n[title: Next]\n'
    const result = readText(source)
    expect(text(result.tree, 'title')).toBe('Demo')
    expect(pages(result.tree)).toHaveLength(2)
    expect(JSON.stringify(result.tree)).toContain('table')
    expect(JSON.stringify(result.tree)).toContain('---')
    expect(meaning(applyChanges(source, formatKoma(source).changes))).toBe(meaning(source))
  })
})
