import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { readText } from '../../core/lang/text'
import { emitKoma } from '../emit'
import { bundledImporters } from '../registry'

const bytes = (text: string) => new TextEncoder().encode(text)
const FIXTURES = new URL('../../../../../tests/fixtures/import-tier2/', import.meta.url)

/** A fictional Beamer file read through the registry and written as Koma without errors. */
async function imported(text: string, name = 'talk.tex') {
  const deck = await bundledImporters().read({ name, bytes: bytes(text) })
  const { source, warnings } = emitKoma(deck)
  expect(readText(source).findings.filter((finding) => finding.level === 'error')).toEqual([])
  return {
    deck,
    source,
    warnings: warnings.map(({ kind, page, summary }) => `${page ?? '-'} ${kind}: ${summary}`),
  }
}

const frame = (body: string, head = '') =>
  `\\documentclass{beamer}\n\\begin{document}\n\\begin{frame}${head}\n${body}\n\\end{frame}\n\\end{document}\n`

describe('IO-017: LaTeX Beamer', () => {
  it('IO-017: the fictional decks in English and Japanese read as pages with covers, lists, columns, math, code, tables and notes', async () => {
    const en = await imported(readFileSync(new URL('beamer-en.tex', FIXTURES), 'utf8'))
    expect(en.deck.format.id).toBe('beamer')
    expect(en.deck.metadata).toEqual({
      title: 'Counting Snails in Tide Pools',
      author: 'Rin Sato, Ola Berg',
      aspectRatio: { width: 16, height: 9 },
    })
    expect(en.source).toContain(
      '---\nlayout: cover\n---\n\n; author: Rin Sato, Ola Berg\n\n[title: Counting Snails in Tide Pools]\n\n[subtitle: A fictional survey]\n\n[authors: Rin Sato, Ola Berg]\n\n[date: Spring term]',
    )
    expect(en.source).toContain(
      '[title: Why count snails?]\n\n[main:\n  Snails are *easy* to find and **slow** to leave — a good start.\n\n  - Low tide every 12\u00a0hours\n  - Pools from $1$ to $5\\,\\mathrm{m^2}$\n    1. North shore\n    2. South shore\n]\n\n"""\nMention the weather that morning.\n"""',
    )
    expect(en.source).toContain('[subtitle: Quadrats and code]')
    expect(en.source).toContain(
      '[col weight=40:\n    [image src="figures/quadrat.png" alt="":]\n  ]',
    )
    expect(en.source).toContain('$$\n    N = \\frac{1}{k}\\sum_{i=1}^{k} n_i\n    $$')
    expect(en.source).toContain('See [the tide table](https://example.org/tides).')
    expect(en.source).toContain('```python\n  count = sum(pools) / len(pools)\n  ```')
    expect(en.source).toContain('| Pool | Snails |\n  | --- | --- |\n  | North | 12 |')
    expect(en.source).toContain('\\begin{aligned}\n  a &= b + c \\\\\n  d &= e\n  \\end{aligned}')
    // A note after a frame belongs to that frame.
    expect(en.source).toMatch(/\[title: Results\][\s\S]*"""\nThank the volunteers\.\n"""\n$/)
    expect(en.warnings).toEqual([
      '- metadata: The Beamer theme is not carried; the page uses a Koma theme',
      '- unsupported: \\newcommand is not run or followed',
      '3 linked-image: The picture figures/quadrat.png is linked, not carried; keep it beside the document',
    ])

    const ja = await imported(readFileSync(new URL('beamer-ja.tex', FIXTURES), 'utf8'))
    expect(ja.deck.metadata.aspectRatio).toEqual({ width: 4, height: 3 })
    expect(ja.source).toContain('[title: 潮だまりの巻貝]\n\n[authors: 佐藤 凛]')
    expect(ja.source).toContain(
      '  - 干潮のときに**数える**\n  - 一つの潮だまりに $n$ 匹\n\n  結果は次のページ。',
    )
    expect(ja.source).toContain('"""\n天気に触れる。\n"""')
    expect(ja.source).toContain('[title: まとめ]\n\n[main:\n  ### 結論\n\n  北の岸に多い。\n]')
    expect(ja.warnings).toEqual([
      '2 unsupported: Overlays and pauses are flattened: every step shows at once',
      '3 unsupported: The box of a block is left to the theme; its title is a heading',
    ])
  })

  it('IO-017: text keeps its marks, LaTeX spellings and inline math; unknown commands keep their text', async () => {
    const { source, warnings } = await imported(
      frame(
        "\\textit{Sea} \\underline{star} \\texttt{x\\_1} ``tide'' 5--6 caf\\'e \\o{} 50\\% \\(a^2\\) \\mycmd{kept} \\url{mailto:crew@example.org}\\\\ next",
        '{Marks}',
      ),
    )
    expect(source).toContain(
      '*Sea* __star__ `x_1` “tide” 5–6 café ø 50% $a^2$ kept [mailto:crew@example.org](mailto:crew@example.org)\n  next',
    )
    expect(warnings).toEqual([
      '1 unsupported: The command \\mycmd is not expanded; its text is kept',
    ])
  })

  it('IO-017: description lists, old-style columns, enumerate and gathered math', async () => {
    const { source } = await imported(
      frame(
        '\\begin{description}\\item[Tide] twice a day\\end{description}\n\n\\begin{columns}\\column{.5\\textwidth} Left \\column{.5\\textwidth} Right\\end{columns}\n\n\\begin{gather}x=1\\\\y=2\\end{gather}',
      ),
    )
    expect(source).toContain('- **Tide** twice a day')
    expect(source).toContain('[col weight=50:\n  Left\n]\n[col weight=50:\n  Right\n]')
    expect(source).toContain('\\begin{gathered}\nx=1\\\\y=2\n\\end{gathered}')
  })

  it('IO-017: a frame without a title flows; sections, the table of contents and drawings are said', async () => {
    const { source, warnings } = await imported(
      `\\documentclass{beamer}\n\\begin{document}\n\\section{Intro}\n\\begin{frame}\\tableofcontents\\end{frame}\n\\begin{frame}[allowframebreaks]\nPlain text.\n\\begin{tikzpicture}\\draw (0,0) -- (1,1);\\end{tikzpicture}\n\\end{frame}\n\\end{document}\n`,
    )
    expect(source).toBe('===\nsize: 4:3\n===\n\nPlain text.\n')
    expect(warnings).toEqual([
      '1 unsupported: \\tableofcontents is not carried',
      '2 unsupported: Frame breaks are not carried; the frame is one page',
      '2 unsupported: The tikzpicture environment is left out',
      '1 unsupported: The empty first page is left out',
    ])
  })
})
