import { describe, expect, it } from 'vitest'
import { readText } from '../../core/lang/text'
import { emitKoma } from '../emit'
import { bundledImporters } from '../registry'

const bytes = (text: string) => new TextEncoder().encode(text)

/** A fictional file read by the importer its text points to, and written as Koma. */
async function imported(text: string, name = 'deck.md', importer?: string) {
  const deck = await bundledImporters().read(
    { name, bytes: bytes(text) },
    importer ? { importer } : {},
  )
  const { source, warnings } = emitKoma(deck)
  const errors = readText(source).findings.filter((finding) => finding.level === 'error')
  expect(errors).toEqual([])
  return {
    format: deck.format.id,
    source,
    warnings: warnings.map(({ kind, page, summary }) => `${page ?? '-'} ${kind}: ${summary}`),
  }
}

const MARP = '---\nmarp: true\n---\n\n'

describe('IO-016: Marp', () => {
  it('IO-016: pages break at ---, an opening heading is the title and the rest the body', async () => {
    const { source } = await imported(
      `${MARP}# Tide Pools\n\n- Snails **many**\n- Crabs _few_\n\n---\n\n## 数え方\n\n| Pool | Count |\n| --- | ---: |\n| North | 12 |\n`,
    )
    expect(source).toBe(
      '[title: Tide Pools]\n\n[main:\n  - Snails **many**\n  - Crabs *few*\n]\n\n+++\n\n[title: 数え方]\n\n[main:\n  | Pool | Count |\n  | --- | ---: |\n  | North | 12 |\n]\n',
    )
  })

  it('IO-016: headingDivider breaks pages before headings too', async () => {
    const { source } = await imported(
      `---\nmarp: true\nheadingDivider: 2\n---\n\n# 一\n\n本文\n\n## 二\n\nText\n`,
    )
    expect(source.split('+++')).toHaveLength(2)
    expect(source).toContain('[title: 二]')
  })

  it('IO-016: comments that are not directives are presenter notes; directives are read or said', async () => {
    const { source, warnings } = await imported(
      `${MARP}<!-- _class: lead -->\n\n# Harbour Talk\n\nA fictional survey\n\n<!-- Welcome, and _breathe_. -->\n\n---\n\n<!-- backgroundColor: #fff -->\n<!-- _class: lead invert -->\n\n# Part two\n`,
    )
    expect(source).toContain(
      '---\nlayout: cover\n---\n\n[title: Harbour Talk]\n\n[subtitle: A fictional survey]\n\n"""\nWelcome, and *breathe*.\n"""',
    )
    expect(source).toContain('---\nlayout: section\n---\n\n[title: Part two]')
    expect(warnings).toEqual([
      '2 unsupported: The Marp directive backgroundColor is not carried',
      '2 unsupported: The Marp class invert is not carried',
    ])
  })

  it('IO-016: a sized picture alone on its line is a Koma picture; Marp keywords leave the alt text', async () => {
    const { source, warnings } = await imported(
      `${MARP}![w:400 h:300px Harbour map](img/map.png)\n\n![bg sepia](img/sky.jpg)\n\nInline ![w:20](img/dot.png) dot\n`,
    )
    expect(source).toContain('[image w=400px h=300px src="img/map.png" alt="Harbour map":]')
    expect(source).toContain('![](img/sky.jpg)')
    expect(source).toContain('Inline ![](img/dot.png) dot')
    expect(warnings).toEqual([
      '1 linked-image: The picture img/map.png is linked, not carried; keep it beside the document',
      '1 linked-image: The picture img/sky.jpg is linked, not carried; keep it beside the document',
      '1 unsupported: A background picture is drawn as an ordinary picture',
      '1 unsupported: The picture filter sepia is not carried',
      '1 linked-image: The picture img/dot.png is linked, not carried; keep it beside the document',
      '1 unsupported: The size of the picture img/dot.png in a line of text is not carried',
    ])
  })

  it('IO-016: math is kept, a one-line display opened onto lines; size and title are settings', async () => {
    const { source, warnings } = await imported(
      '---\nmarp: true\nsize: 4:3\ntitle: 潮の数学\ntheme: gaia\n---\n\n# Mean\n\n$$ \\bar{x} = 9 $$\n\nWith $n = 4$ pools and $5 each.\n',
    )
    expect(source.startsWith('===\ntitle: 潮の数学\nsize: 4:3\n===\n')).toBe(true)
    expect(source).toContain('$$\n  \\bar{x} = 9\n  $$')
    expect(source).toContain('With $n = 4$ pools and \\$5 each.')
    expect(warnings).toEqual(['- metadata: The Marp theme is not carried'])
  })

  it('IO-016: custom CSS is left out and said, with its page', async () => {
    const { source, warnings } = await imported(
      `${MARP}# A\n\n---\n\n# B\n\n<style scoped>\nh1 { color: red; }\n</style>\n\nText\n`,
    )
    expect(source).not.toContain('color')
    expect(warnings).toEqual(['2 unsupported: Custom CSS is left out'])
  })

  it('IO-016: a style sheet or script written on one line is left out and said too', async () => {
    const { source, warnings } = await imported(
      `${MARP}# A\n\n<style>h1 { color: red; }</style>\n\n<script>run()</script>\n\nText\n`,
    )
    expect(source).not.toContain('color')
    expect(source).not.toContain('run()')
    expect(source).toContain('Text')
    expect(warnings).toEqual([
      '1 unsupported: Custom CSS is left out',
      '1 unsupported: A script is left out',
    ])
  })
})

describe('IO-016: Slidev', () => {
  it('IO-016: the first page is a cover; a page settings block names the next layout', async () => {
    const { format, source, warnings } = await imported(
      '---\ntheme: seriph\ntitle: Harbour Lights\naspectRatio: 16/9\n---\n\n# Harbour Lights\n\nA study\n\n---\nlayout: section\nclass: text-center\n---\n\n# Measurements\n\n---\n\n## Plain page\n\nText\n',
    )
    expect(format).toBe('slidev')
    expect(source).toBe(
      '===\ntitle: Harbour Lights\nsize: 16:9\n===\n\n---\nlayout: cover\n---\n\n[title: Harbour Lights]\n\n[subtitle: A study]\n\n+++\n\n---\nlayout: section\n---\n\n[title: Measurements]\n\n+++\n\n[title: Plain page]\n\n[main: Text]\n',
    )
    expect(warnings).toEqual([
      '- metadata: The Slidev theme is not carried; the Koma theme decides the look',
      '2 metadata: The Slidev page setting class is not carried',
    ])
  })

  it('IO-016: two-cols splits at ::right:: into two Koma columns with the code highlights kept', async () => {
    const { source } = await imported(
      '---\ntheme: default\n---\n\n# Cover\n\n---\nlayout: two-cols\n---\n\n# Beams\n\n- Fixed\n- Rotating\n\n::right::\n\n```ts {2,4-5}\nconst a = 1\nconst b = 2\n```\n\n<!-- Point at line two. -->\n',
    )
    expect(source).toContain(
      '[title: Beams]\n\n[main:\n  [col:\n    - Fixed\n    - Rotating\n  ]\n  [col:\n    ```ts {2,4-5}\n    const a = 1\n    const b = 2\n    ```\n  ]\n]\n\n"""\nPoint at line two.\n"""',
    )
  })

  it('IO-016: two-cols-header keeps the text above the columns; only closing comments are notes', async () => {
    const { source } = await imported(
      '---\nlayout: two-cols-header\n---\n\n## 二つの方式\n\n<!-- a note to self, not spoken -->\n\n比べる。\n\n::left::\n\n左\n\n::right::\n\n右\n\n<!--\n左右を指す。\n-->\n',
    )
    expect(source).toBe(
      '[title: 二つの方式]\n\n[main:\n  比べる。\n\n  [col:\n    左\n  ]\n  [col:\n    右\n  ]\n]\n\n"""\n左右を指す。\n"""\n',
    )
  })

  it('IO-016: Vue components and HTML tags are left out with their text kept, and said', async () => {
    const { source, warnings } = await imported(
      '---\ntheme: default\nlayout: default\n---\n\n# Glow\n\n<v-click>\n\nThe beam fades.\n\n</v-click>\n\n<Counter :count="10" />\n\n<div class="grid">\n\nKept text\n\n</div>\n\n```js {monaco}\nlog()\n```\n\n```ts {1|2}\nx()\n```\n',
    )
    expect(source).toContain(
      'The beam fades.\n\n  Kept text\n\n  ```js\n  log()\n  ```\n\n  ```ts\n  x()\n  ```',
    )
    expect(warnings).toEqual([
      '- metadata: The Slidev theme is not carried; the Koma theme decides the look',
      '1 unsupported: The code option {monaco} is not carried',
      '1 unsupported: Code highlights shown step by step are left out',
      '1 unsupported: The Vue component <v-click> is left out; its text is kept',
      '1 unsupported: The Vue component <Counter> is left out; its text is kept',
      '1 unsupported: The HTML element <div> is left out; its text is kept',
    ])
  })

  it('IO-016: an unknown layout is an ordinary page, said with its page', async () => {
    const { source, warnings } = await imported(
      '---\ntheme: default\n---\n\n# A\n\n---\nlayout: quote\n---\n\n# Said\n',
    )
    expect(source).not.toContain('quote')
    expect(warnings).toContain(
      '2 unsupported: The Slidev layout quote is drawn as an ordinary page',
    )
  })
})

describe('IO-016: Quarto', () => {
  it('IO-016: the settings make a cover; ## breaks pages, # opens a section', async () => {
    const { source, warnings } = await imported(
      '---\ntitle: "Kelp Notes"\nsubtitle: A dive log\nauthor:\n  - name: Ada Brightwater\n  - Bo Saltmarsh\ndate: 2026-03-14\nformat:\n  revealjs:\n    width: 1600\n    height: 900\n    incremental: true\n---\n\n# Background\n\n## Why kelp {#why .smaller}\n\n- Grows $0.5$ m a day\n\n---\n\nThank you.\n',
      'kelp.qmd',
    )
    expect(source).toBe(
      '===\ntitle: Kelp Notes\nsize: 16:9\n===\n\n---\nlayout: cover\n---\n\n[title: Kelp Notes]\n\n[subtitle: A dive log]\n\n[authors: Ada Brightwater, Bo Saltmarsh]\n\n[date: 2026-03-14]\n\n+++\n\n---\nlayout: section\n---\n\n[title: Background]\n\n+++\n\n[title: Why kelp]\n\n[main:\n  - Grows $0.5$ m a day\n]\n\n+++\n\nThank you.\n',
    )
    expect(warnings).toEqual([
      '- metadata: The Quarto setting incremental is not carried',
      '3 unsupported: The heading attributes {#why .smaller} are not carried',
    ])
  })

  it('IO-016: .notes are presenter notes and .columns weighted Koma columns', async () => {
    const { source } = await imported(
      '## 調査地\n\n:::: {.columns}\n::: {.column width="40%"}\n北\n:::\n::: {.column width="60%"}\n```{.python code-line-numbers="2"}\na = 1\nb = 2\n```\n:::\n::::\n\n::: {.notes}\n違いを*強調*する。\n:::\n',
      'sites.qmd',
    )
    expect(source).toBe(
      '[title: 調査地]\n\n[main:\n  [col weight=40:\n    北\n  ]\n  [col weight=60:\n    ```python {2}\n    a = 1\n    b = 2\n    ```\n  ]\n]\n\n"""\n違いを*強調*する。\n"""\n',
    )
  })

  it('IO-016: other divs, cells and picture attributes keep their content and are said', async () => {
    const { source, warnings } = await imported(
      '---\nformat: revealjs\n---\n\n## Results\n\n::: {.incremental}\n- Rose\n:::\n\n```{r}\nsummary(x)\n```\n\n![Kelp](img/kelp.png){width=50% .lightbox}\n',
    )
    expect(source).toContain(
      '- Rose\n\n  ```r\n  summary(x)\n  ```\n\n  [image w=50% src="img/kelp.png" alt=Kelp:]',
    )
    expect(warnings).toEqual([
      '1 unsupported: Steps (.incremental, .fragment) are shown all at once',
      '1 unsupported: The r cell is kept as code; it is not run',
      '1 linked-image: The picture img/kelp.png is linked, not carried; keep it beside the document',
      '1 unsupported: The picture class .lightbox is not carried',
    ])
  })
})

describe('IO-016: explicit importers and refusals', () => {
  it('IO-016: a slide importer reads plain Markdown when named; typography Koma cannot show is refused', async () => {
    const { format, source } = await imported('# Only\n\nText\n', 'deck.md', 'marp')
    expect(format).toBe('marp')
    expect(source).toBe('[title: Only]\n\n[main: Text]\n')
    await expect(
      bundledImporters().read({ name: 'deck.md', bytes: bytes(`${MARP}# A\n\na~~b~~c\n`) }),
    ).rejects.toMatchObject({ reason: 'unsupported-typography', variant: 'marp' })
    await expect(
      bundledImporters().read(
        { name: 'deck.md', bytes: new Uint8Array([0xff, 0xfe]) },
        { importer: 'slidev' },
      ),
    ).rejects.toMatchObject({ reason: 'unreadable' })
  })
})
