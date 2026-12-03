import { describe, expect, it } from 'vitest'
import { isLazy } from './importer'
import { LAZY_IMPORTERS } from './lazy'
import { bundledImporters } from './registry'

const bytes = (text: string) => new TextEncoder().encode(text)
const detected = (name: string, text: string | Uint8Array) =>
  bundledImporters().detect({ name, bytes: typeof text === 'string' ? bytes(text) : text })?.id

describe('IO-010, IO-017, IO-018, IO-019: tier-2 importers', () => {
  it('IO-010: Beamer, Reveal.js, remark and PDF are described up front and load only when read', async () => {
    expect(LAZY_IMPORTERS.map((entry) => entry.id)).toEqual(['beamer', 'reveal', 'remark', 'pdf'])
    expect(LAZY_IMPORTERS.every(isLazy)).toBe(true)
    const importers = bundledImporters()
    expect(importers.byName('talk.TEX')?.id).toBe('beamer')
    expect(importers.byName('talk.htm')?.id).toBe('reveal')
    expect(importers.byName('talk.pdf')?.id).toBe('pdf')
    expect(bundledImporters(['pdf']).byName('talk.pdf')).toBeUndefined()
    const beamer = importers.get('beamer')
    if (!beamer || !isLazy(beamer)) throw new Error('beamer is tier 2')
    const first = await importers.load(beamer)
    expect(await importers.load(beamer)).toBe(first)
    expect(first.id).toBe('beamer')
  })

  it('IO-017: Beamer is a .tex file whose class is beamer; another LaTeX class is not', () => {
    expect(detected('talk.tex', '% fictional\n\\documentclass[aspectratio=169]{beamer}\n')).toBe(
      'beamer',
    )
    expect(detected('talk.tex', '\\documentclass { beamer }')).toBe('beamer')
    expect(detected('paper.tex', '\\documentclass{article}\n')).toBeUndefined()
    expect(detected('talk.txt', '\\documentclass{beamer}\n')).toBeUndefined()
  })

  it('IO-018: remark goes before Reveal.js, each by its own marks; other HTML is neither', () => {
    expect(detected('a.html', '<div class="reveal"><div class="slides"></div></div>')).toBe(
      'reveal',
    )
    expect(detected('a.html', '<script src="dist/reveal.js"></script>')).toBe('reveal')
    expect(
      detected(
        'a.html',
        '<textarea id="source"># A</textarea><script src="remark-latest.min.js"></script>',
      ),
    ).toBe('remark')
    expect(
      detected('a.html', '<textarea id=source></textarea><script>remark.create()</script>'),
    ).toBe('remark')
    expect(detected('a.html', '<p>A fictional page</p>')).toBeUndefined()
    expect(detected('a.htm', '<script src="remark.js"></script>')).toBeUndefined()
  })

  it('IO-019: PDF is taken by its header, named .pdf or binary; Markdown starting like one stays Markdown', () => {
    expect(detected('talk.pdf', bytes('%PDF-1.7\n'))).toBe('pdf')
    expect(detected('talk.bin', new Uint8Array([...bytes('%PDF-1.7\n%'), 0xe2, 0xe3]))).toBe('pdf')
    expect(detected('talk.md', bytes('%PDF-1.7 is a version\n'))).toBe('markdown')
    expect(detected('talk.pdf', bytes('PDF-1.7\n'))).toBeUndefined()
  })
})
