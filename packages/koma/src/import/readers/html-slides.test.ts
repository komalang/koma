import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { readText } from '../../core/lang/text'
import { emitKoma } from '../emit'
import { bundledImporters } from '../registry'

const bytes = (text: string) => new TextEncoder().encode(text)
const FIXTURES = new URL('../../../../../tests/fixtures/import-tier2/', import.meta.url)
const fixture = (name: string) => readFileSync(new URL(name, FIXTURES), 'utf8')

async function imported(text: string, name = 'talk.html') {
  const deck = await bundledImporters().read({ name, bytes: bytes(text) })
  const { source, warnings } = emitKoma(deck)
  expect(readText(source).findings.filter((finding) => finding.level === 'error')).toEqual([])
  return {
    deck,
    source,
    warnings: warnings.map(({ kind, page, summary }) => `${page ?? '-'} ${kind}: ${summary}`),
  }
}

const reveal = (sections: string) =>
  `<html><head><title>Fictional</title></head><body><div class="reveal"><div class="slides">${sections}</div></div><script src="reveal.js"></script></body></html>`
const remark = (markdown: string) =>
  `<html><body><textarea id="source">\n${markdown}\n</textarea><script src="remark.min.js"></script><script>remark.create()</script></body></html>`

describe('IO-018: Reveal.js', () => {
  it('IO-018: the fictional pages in English and Japanese read sections, stacks, notes, code, pictures, math and Markdown sections', async () => {
    const en = await imported(fixture('reveal-en.html'))
    expect(en.deck.format.id).toBe('reveal')
    expect(en.deck.metadata.title).toBe('Harbour Seals & Tides')
    expect(en.deck.slides).toHaveLength(5)
    expect(en.source).toContain(
      '---\nlayout: cover\n---\n\n[title: Harbour Seals]\n\n[subtitle: A fictional field report]',
    )
    expect(en.source).toContain(
      '[title: Counts]\n\n[main:\n  - North rocks: **14**\n  - South rocks: *9*\n    - two pups\n]\n\n"""\nPause after the counts.\n"""',
    )
    expect(en.source).toContain(
      '```python\n  def mean(counts):\n      return sum(counts) / len(counts)\n  ```',
    )
    expect(en.source).toContain('[image src="images/rocks.png" alt="The rocks at low tide":]')
    expect(en.source).toContain('See [the survey page](https://example.org/seals).')
    expect(en.source).toContain('$$\n  \\bar{x} = \\frac{1}{n}\\sum x_i\n  $$')
    expect(en.source).toContain(
      '[title: Next steps]\n\n[main:\n  - Count again in *May*\n  - Share the data\n]\n\n"""\nThank the boat crew.\n"""',
    )
    expect(en.source).not.toMatch(/teal|Reveal\.initialize|stylesheet/)
    expect(en.warnings).toEqual([
      '2 unsupported: The page background is not carried',
      '2 unsupported: Fragments are flattened: every step shows at once',
      '4 linked-image: The picture images/rocks.png is linked, not carried; keep it beside the document',
    ])

    const ja = await imported(fixture('reveal-ja.html'))
    expect(ja.source).toContain('[title: 干潟の観察]\n\n[subtitle: 架空の報告]')
    expect(ja.source).toContain('| 場所 | 数 |\n  | --- | --- |\n  | 東 | 12 |\n  | 西 | 7 |')
    expect(ja.source).toContain('"""\n東が多い理由を話す。\n"""')
  })

  it('IO-018: a Markdown section splits at its dashed separators, and a separator it cannot read is said', async () => {
    const split = await imported(
      reveal(
        '<section data-markdown data-separator="^\\n---\\n$" data-separator-vertical="^\\n--\\n$"><textarea data-template>\n## One\n---\n## Two\n--\n## Three\n</textarea></section>',
      ),
    )
    expect(split.deck.slides).toHaveLength(3)
    const odd = await imported(
      reveal(
        '<section data-markdown data-separator="^(a+)+$"><textarea>## Only\n</textarea></section>',
      ),
    )
    expect(odd.deck.slides).toHaveLength(1)
    expect(odd.warnings).toEqual([
      '1 unsupported: The separator ^(a+)+$ is not read; the section is one page',
    ])
  })
})

describe('IO-018: remark.js', () => {
  it('IO-018: the fictional pages in English and Japanese read covers, steps, notes and pictures', async () => {
    const en = await imported(fixture('remark-en.html'))
    expect(en.deck.format.id).toBe('remark')
    expect(en.deck.metadata.title).toBe('Kelp Forests')
    expect(en.source).toContain(
      '---\nlayout: cover\n---\n\n[title: Kelp Forests]\n\n[subtitle: A fictional reading group]',
    )
    expect(en.source).toContain(
      '[main:\n  - Grows *fast*\n  - Shelters fish\n  - Stores carbon\n]\n\n"""\nAsk who has dived in one.\n"""',
    )
    expect(en.source).toContain(
      '$$\n  G = r \\cdot B\n  $$\n\n  [image src="img/kelp.png" alt="Kelp chart":]',
    )
    expect(en.warnings).toEqual([
      '2 unsupported: Steps (--) are flattened: every step shows at once',
      '3 linked-image: The picture img/kelp.png is linked, not carried; keep it beside the document',
    ])
    const ja = await imported(fixture('remark-ja.html'))
    expect(ja.source).toContain('[title: 理由]\n\n[main:\n  - 速く育つ\n  - 魚が隠れる\n]')
    expect(ja.source).toContain('"""\n潜ったことがある人に聞く。\n"""')
  })

  it('IO-018: template and excluded slides are left out, other classes and settings said, .class[] styling dropped', async () => {
    const { deck, source, warnings } = await imported(
      remark(
        'layout: true\n\n# Template\n\n---\n\nclass: inverse\nname: start\n\n# Tides\n\n.red[Low] water\n\n---\nexclude: true\n\n# Hidden',
      ),
    )
    expect(deck.slides).toHaveLength(1)
    expect(source).toBe('[title: Tides]\n\n[main: Low water]\n')
    expect(warnings).toEqual([
      '1 unsupported: A layout or excluded slide is left out',
      '1 unsupported: The class inverse is not carried',
      "1 unsupported: remark's .class[…] styling is not carried; its text is kept",
      '2 unsupported: A layout or excluded slide is left out',
    ])
  })

  it('IO-018: a remark page whose slides come from another file is refused', async () => {
    await expect(
      bundledImporters().read(
        {
          name: 'talk.html',
          bytes: bytes(
            '<script src="remark.js"></script><script>remark.create({sourceUrl: "talk.md"})</script>',
          ),
        },
        { importer: 'remark' },
      ),
    ).rejects.toMatchObject({ reason: 'unreadable' })
  })
})
