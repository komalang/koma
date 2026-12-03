/**
 * A fictional research talk shaped like a preliminary review: about 70 pages in the plain
 * theme, with some 40 figures (SVG charts, tall and wide PNGs, PDF figures that draw), tables,
 * inline and display math, speaker notes, side-by-side columns, sections, a cover and footers.
 * Everything is invented and made here, so the deck and its pictures need no files in the
 * repository and carry no one's data.
 */

import { figurePdf } from './figure-pdf'
import { greyPng } from './png'

/** A small invented line chart: `points` rising values, drawn as an SVG polyline. */
function chartSvg(seed: number): string {
  const points = Array.from({ length: 8 }, (_, i) => {
    const y = 150 - ((i * 17 + seed * 11) % 120)
    return `${20 + i * 40},${y}`
  }).join(' ')
  return `<svg xmlns="http://www.w3.org/2000/svg" width="320" height="180" viewBox="0 0 320 180"><rect width="320" height="180" fill="#f7f7f5"/><path d="M20 160H310M20 20V160" stroke="#555" stroke-width="1.5"/><polyline points="${points}" fill="none" stroke="#1f5f8b" stroke-width="3"/></svg>`
}

/** A fictional device sketch, taller than wide. */
function sketchSvg(seed: number): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="200" height="260" viewBox="0 0 200 260"><rect x="20" y="20" width="160" height="220" rx="12" fill="none" stroke="#333" stroke-width="3"/><circle cx="100" cy="${80 + (seed % 5) * 10}" r="30" fill="#c86b3c"/><path d="M40 200H160" stroke="#333" stroke-width="3"/></svg>`
}

const IDS = ['ibmq_rochester', 'ibmq_montreal', 'ibmq_toronto', 'ibmq_brooklyn', 'ibmq_manhattan']

/** The deck's source and every file it refers to, by path relative to the deck. */
export type LargeDeck = { source: string; files: Record<string, Uint8Array>; pages: number }

/**
 * Shapes of the generated deck. The defaults give the 70-page talk the command-line checks use;
 * `thesisDeck` asks for the size of a real pre-review deck the app is timed on.
 */
export type LargeDeckOptions = {
  /** Pages in each of the four parts, after the part's own section page. */
  perPart?: number
  /** Lines of speaker notes added to every content page, as a speaker writes them out. */
  noteLines?: number
  /** An appendix page with two more figures. */
  appendix?: boolean
  /** The deck's language (`en` by default). */
  lang?: string
  /** Numbers every page "n / pages" in the footer, as a talk usually does. */
  paginate?: boolean
  /**
   * Every other run of eight pages shows two of its figure pages as builds instead: two lists
   * and a formula revealed in three steps (FMT-016).
   */
  steps?: boolean
}

/** About 1,900 lines, 68 pages and 45 figures (43 picture files): a thesis pre-review deck. */
export const thesisDeck = (options: Pick<LargeDeckOptions, 'lang' | 'paginate'> = {}): LargeDeck =>
  largeDeck({ perPart: 15, noteLines: 7, appendix: true, ...options })

/**
 * 200 pages and about 110 figures: a long lecture or several talks merged, the size the app is
 * checked to stay quick on. Builds in steps stand in for some of the figure pages.
 */
export const bigDeck = (options: Pick<LargeDeckOptions, 'lang' | 'paginate'> = {}): LargeDeck =>
  largeDeck({ perPart: 48, noteLines: 7, appendix: true, steps: true, ...options })

export function largeDeck(options: LargeDeckOptions = {}): LargeDeck {
  const {
    perPart = 16,
    noteLines = 0,
    appendix = false,
    lang = 'en',
    paginate = false,
    steps = false,
  } = options
  const encode = (text: string) => new TextEncoder().encode(text)
  const files: Record<string, Uint8Array> = {}
  let figures = 0
  const chart = () => {
    const path = `figures/chart-${++figures}.svg`
    files[path] = encode(chartSvg(figures))
    return path
  }
  const sketch = () => {
    const path = `figures/sketch-${++figures}.svg`
    files[path] = encode(sketchSvg(figures))
    return path
  }
  const tall = () => {
    const path = `figures/tall-${++figures}.png`
    files[path] = greyPng(1400, 1623, 0x50 + (figures % 4) * 0x10)
    return path
  }
  const wide = () => {
    const path = `figures/wide-${++figures}.png`
    files[path] = greyPng(1600, 900, 0x70)
    return path
  }
  files['figures/drawn.pdf'] = figurePdf()
  const pdf = (page: 1 | 2) => {
    figures++
    return `figures/drawn.pdf#page=${page}`
  }

  const pages: string[] = []
  // Written-out notes: one invented sentence a line, as a speaker drafts what to say.
  const spoken = (n: number) =>
    Array.from(
      { length: noteLines },
      (_, k) => `- Say the invented point ${k + 1} of page ${n} slowly and look up.`,
    ).join('\n')
  const page = (layout: string, body: string, notes?: string) => {
    const said =
      layout === 'content' && noteLines > 0
        ? [notes, spoken(pages.length + 1)].filter(Boolean).join('\n\n')
        : notes
    pages.push(
      `---\nlayout: ${layout}\n---\n\n${body.trim()}\n${said ? `\n"""\n${said}\n"""\n` : ''}`,
    )
  }
  const footer = (n: number) => `[footer: Fictional preliminary review · ${n}]`

  page(
    'cover',
    `[label: Preliminary review]
[title: Echoes in an invented qubit array]
[subtitle: A fictional study for testing a long deck]
[authors: A. Presenter]
[affiliations: Department of Imaginary Physics]
[date: 11 November 2026]`,
    'Welcome the committee. Everything in this talk is invented.',
  )
  page(
    'content',
    `[title: Outline]
[main:
  1. Background
  2. Method
  3. Results
  4. Outlook
]`,
  )

  const sections = ['Background', 'Method', 'Results', 'Outlook']
  for (const [s, name] of sections.entries()) {
    page('section', `[label: Part ${s + 1}]\n[title: ${name}]`)
    for (let i = 0; i < perPart; i++) {
      const n = pages.length + 1
      const title = `${name}: point ${i + 1}`
      if (steps && i % 16 >= 8 && (i % 8 === 2 || i % 8 === 6)) {
        page(
          'content',
          `[title: ${title}]
[main:
  [box step=1:
    - The invented signal rises first.
    - Its made-up width is $${i + 2}\\,\\mathrm{ns}$.
  ]
  [box step=2:
    - Then the fictional echo returns.
  ]
  [box step=3:
    $$
    A(t) = A_0 e^{-t/T_2} \\cos(\\omega t + ${i})
    $$
  ]
]
${footer(n)}`,
          'Reveal each step after the committee has read the last.',
        )
        continue
      }
      switch (i % 8) {
        case 0:
          page(
            'content',
            `[title: ${title}]
[subtitle: The coupling sets the fictional rate.]
[main:
  - The invented array has $N = ${10 + i}$ sites.
  - Each site decays with $T_1 \\approx ${20 + i}\\,\\mu s$ (made up).
  - Neighbours interact through $H = J \\sum_i \\sigma_i \\sigma_{i+1}$.
]
${footer(n)}`,
            `Point out the made-up decay time on page ${n}.`,
          )
          break
        case 1:
          page(
            'content',
            `[title: ${title}]
[main:
  [row:
    [col weight=5:
      ![A tall fictional set-up ${n}](${tall()})
    ]
    [col weight=4:
      - The source sits on the left
      - The detector on the right
      - Distances are invented
    ]
  ]
]`,
          )
          break
        case 2:
          page(
            'content',
            `[title: ${title}]
[main:
  [col weight=2:
    [figure:
      [image src="${chart()}" alt="Fictional rising curve ${n}.":]
      Invented counts against time.
    ]
  ]
  [col:
    The curve rises as the fictional model predicts.

    - Slope: $0.${i + 1}$ per step
    - Noise: invented
  ]
]`,
            'Read the axis labels aloud.',
          )
          break
        case 3:
          page(
            'content',
            `[title: ${title}]
[main:
  | Device | Qubits | T1 (us) | T2 (us) | Gate (ns) | Error |
  | --- | --- | --- | --- | --- | --- |
${IDS.map((id, k) => `  | ${id} | ${27 + k} | ${60 + k * 3} | ${50 + k * 2} | ${35 + k} | 0.0${k + 1} |`).join('\n')}
]
${footer(n)}`,
          )
          break
        case 4:
          page(
            'content',
            `[title: ${title}]
[main:
  [col:
    **Model**

    A fictional summary uses $s = a + b$.

    [math:
      s = \\frac{1}{n}\\sum_{k=1}^{n} x_k
    ]
  ]
  [col:
    ![A fictional sketch ${n}](${sketch()})
  ]
]`,
          )
          break
        case 5:
          page(
            'content',
            `[title: ${title}]
[main:
  ![A wide fictional measurement ${n}](${i % 2 ? wide() : chart()})
]`,
            'Let the picture speak; keep this page short.',
          )
          break
        case 6:
          page(
            'content',
            `[title: ${title}]
[main:
  [row:
    [col weight=1:
      [figure:
        [image src="${s % 2 ? pdf(1) : pdf(2)}" alt="A fictional PDF figure ${n}":]
        Drawn from an invented PDF.
      ]
    ]
    [col weight=1:
      [figure:
        [image src="${chart()}" alt="A second fictional chart ${n}":]
        The same invented data, smoothed.
      ]
    ]
  ]
]
${footer(n)}`,
          )
          break
        default:
          page(
            'content',
            `[title: ${title}]
[main:
  The invented energy is

  $$
  E = \\hbar \\omega \\left(n + \\tfrac{1}{2}\\right) + ${i}
  $$

  with $\\omega$ chosen for illustration.
]`,
          )
      }
    }
  }
  if (appendix)
    page(
      'content',
      `[title: Appendix: extra figures]
[main:
  [row:
    [col:
      ![An extra fictional sketch](${sketch()})
    ]
    [col:
      ![An extra fictional chart](${chart()})
    ]
  ]
]`,
    )
  page(
    'content',
    `[title: Takeaways]
[main:
  - The fictional array behaves as the invented model says.
  - Every number in this talk is made up.
  - Next: invent a larger array.
]`,
    'Thank the committee.',
  )

  const source = `===\ntitle: Fictional preliminary review\nlang: ${lang}\ntheme: default\n${paginate ? 'paginate: true\n' : ''}===\n\n${pages.map((p) => `+++\n\n${p}`).join('\n')}`
  if (figures < 40) throw new Error(`Only ${figures} figures`)
  return { source, files, pages: pages.length }
}
