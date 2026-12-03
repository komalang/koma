import { describe, expect, it } from 'vitest'
import { bundledImporters } from '../registry'
import { detectSlideFormat, splitFrontmatter } from './detect'

const bytes = (text: string) => new TextEncoder().encode(text)

describe('IO-016: which slide tool a Markdown file is written for', () => {
  it.each([
    ['---\nmarp: true\n---\n# Tide\n', '.md', 'marp'],
    ['# Tide\n\n<!-- _class: lead -->\n', '.md', 'marp'],
    ['# Tide\n\n<!-- paginate: true -->\n', '.md', 'marp'],
    ['# 潮\n\n<!--\nheadingDivider: 2\n-->\n', '.md', 'marp'],
    ['---\ntheme: seriph\n---\n# Harbour\n', '.md', 'slidev'],
    ['---\nlayout: cover\n---\n# Harbour\n', '.md', 'slidev'],
    ['# Harbour\n\nleft\n\n::right::\n\nright\n', '.md', 'slidev'],
    ['# One\n\n---\nlayout: section\n---\n\n# Two\n', '.md', 'slidev'],
    ['---\nformat: revealjs\n---\n## Kelp\n', '.md', 'quarto'],
    ['---\ntitle: 藻場\nformat:\n  revealjs:\n    slide-level: 2\n---\n## 藻場\n', '.md', 'quarto'],
    ['## Kelp\n', '.qmd', 'quarto'],
    ['## Kelp\n\n::: {.notes}\nSay it.\n:::\n', '.md', 'quarto'],
    ['## Kelp\n\n:::: {.columns}\n::: {.column}\nA\n:::\n::::\n', '.md', 'quarto'],
  ])('IO-016: %j as %s is %s', (text, extension, format) => {
    expect(detectSlideFormat(text, extension)).toBe(format)
  })

  it.each([
    '# Harbour Survey\n\n_Draft_ by the __tide club__.\n',
    '---\ntitle: Notes only\n---\n# Harbour\n',
    '# 港\n\n<!-- an ordinary comment -->\n\n***\n\n---\n\nText\n',
    '| a | b |\n| --- | --- |\n| 1 | 2 |\n',
  ])('IO-016: %j is plain Markdown', (text) => {
    expect(detectSlideFormat(text, '.md')).toBeUndefined()
  })

  it("IO-016: Marp's own switch wins over Slidev's settings, and Quarto's format over Marp's comments", () => {
    expect(detectSlideFormat('---\nmarp: true\ntheme: gaia\n---\n', '.md')).toBe('marp')
    expect(detectSlideFormat('---\ntheme: gaia\n---\n<!-- _class: lead -->\n', '.md')).toBe('marp')
    expect(detectSlideFormat('---\nformat: revealjs\n---\n<!-- _class: x -->\n', '.md')).toBe(
      'quarto',
    )
  })

  it('IO-016: the frontmatter is read with a BOM and CRLF, and only at the start', () => {
    expect(splitFrontmatter('﻿---\r\nmarp: true\r\n---\r\n# A\r\n')).toEqual({
      yaml: 'marp: true',
      body: '# A\r\n',
    })
    expect(splitFrontmatter('# A\n---\nmarp: true\n---\n').yaml).toBeUndefined()
  })

  it('IO-010, IO-016: the registry tries the slide tools before Markdown, and a name alone is Markdown', () => {
    const importers = bundledImporters()
    const detect = (name: string, text: string) =>
      importers.detect({ name, bytes: bytes(text) })?.id
    expect(detect('deck.md', '---\nmarp: true\n---\n# A\n')).toBe('marp')
    expect(detect('deck.markdown', '---\ntheme: default\n---\n# A\n')).toBe('slidev')
    expect(detect('deck.qmd', '## A\n')).toBe('quarto')
    expect(detect('deck.md', '# A\n')).toBe('markdown')
    // Text the slide tools do not take under another extension is not theirs.
    expect(detect('deck.txt', '---\nmarp: true\n---\n')).toBeUndefined()
    expect(importers.byName('deck.md')?.id).toBe('markdown')
    expect(importers.byName('Deck.QMD')?.id).toBe('quarto')
  })
})
