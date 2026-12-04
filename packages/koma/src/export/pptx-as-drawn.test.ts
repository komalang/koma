// @vitest-environment jsdom
import JSZip from 'jszip'
import { afterEach, describe, expect, it } from 'vitest'
import { captioned, type Frame } from './measure'
import { columnParts } from './nested-columns'
import { type Paragraph, tablesOf } from './paragraphs'
import { plainFormulas } from './plain-formulas'
import { buildPptx } from './pptx/pptx'
import { texTextLoses } from './tex-text'

// What the comparison of a real deck's PowerPoint export with the app's drawing found
// (scripts/export-compare.mjs): each is kept here as the export's promise.

const PAGE = { width: 1920, height: 1080 }
const EMU = 9525

const paragraph = (text: string, spaceBefore = 0, more: Partial<Paragraph> = {}): Paragraph => ({
  runs: [{ text }],
  fontSize: 24,
  spaceBefore,
  level: 0,
  ...more,
})

async function slideXml(frames: Frame[]) {
  const blob = await buildPptx([{ images: [], notes: '', frames }], PAGE)
  const zip = await JSZip.loadAsync(await blob.arrayBuffer())
  return (await zip.file('ppt/slides/slide1.xml')?.async('string')) ?? ''
}

const shapes = (xml: string) => [...xml.matchAll(/<p:sp>.*?<\/p:sp>/gs)].map(([shape]) => shape)

afterEach(() => {
  document.body.replaceChildren()
})

describe('LANG-028, EXP-002: a callout’s marker is drawn over its box', () => {
  it('writes the marker after the filled text box it sits on', async () => {
    const xml = await slideXml([
      {
        x: 100,
        y: 100,
        w: 800,
        h: 120,
        r: 0,
        look: {
          fill: 'F4F5F9',
          shape: 'round',
          radius: 12,
          marker: { text: '目的', x: 20, y: 20, w: 120, h: 30, fontSize: 24, bold: true },
          inset: { left: 160, right: 20 },
        },
        paragraphs: [paragraph('Held text', 0, { face: 'Noto Sans CJK JP' })],
        pictures: [],
      },
    ])
    const order = shapes(xml).map((shape) =>
      shape.includes('<a:t>目的</a:t>') ? 'marker' : shape.includes('Held text') ? 'box' : '',
    )
    expect(order.filter(Boolean)).toEqual(['box', 'marker'])
    // In the face of the box's text, not the file's default.
    const marker = shapes(xml).find((shape) => shape.includes('<a:t>目的</a:t>'))
    expect(marker).toContain('typeface="Noto Sans CJK JP"')
  })
})

describe('LYT-009, EXP-002: the page number is drawn as the text beside it', () => {
  it('gives the number’s own text the size, weight, face and line height, on one line', async () => {
    const xml = await slideXml([
      {
        x: 1800,
        y: 1000,
        w: 26,
        h: 32,
        r: 0,
        field: 'slide-number',
        oneLine: true,
        paragraphs: [
          {
            ...paragraph('1', 0, { face: 'Noto Sans CJK JP', lineHeight: 30.8 }),
            fontSize: 22,
            runs: [{ text: '1', bold: true, color: '888B98' }],
          },
        ],
        pictures: [],
      },
    ])
    const number = shapes(xml).find((shape) => shape.includes('type="sldNum"')) ?? ''
    expect(number).toMatch(
      /<a:fld [^>]*type="slidenum"><a:rPr lang="en-US" sz="1650" b="1"><a:solidFill><a:srgbClr val="888B98"\/><\/a:solidFill><a:latin typeface="Noto Sans CJK JP"[^>]*\/>/,
    )
    expect(number).toContain('<a:bodyPr wrap="none"')
    expect(number).toContain('<a:pPr algn="r"><a:lnSpc><a:spcPts val="2310"/></a:lnSpc></a:pPr>')
    // Its right edge where the number ends; grown to the left for a wider number.
    const [, x, , w] = /<a:off x="(\d+)" y="(\d+)"\/><a:ext cx="(\d+)"/.exec(number) ?? []
    expect(Math.round((Number(x) + Number(w)) / EMU)).toBe(1826)
    expect(Math.round(Number(w) / EMU)).toBe(52)
  })
})

describe('TBL-007, EXP-002, EXP-005: a table cell keeps its emphasis and reads its formulas', () => {
  it('reads a bold word, a formula and a line break in a cell as runs', () => {
    const box = document.createElement('div')
    box.innerHTML =
      '<table><tr><td><strong>CR</strong> and <span class="math"><annotation encoding="application/x-tex">\\sqrt{\\mathrm{bSWAP}}</annotation></span><br>next</td><td>plain</td></tr></table>'
    document.body.append(box)
    const [table] = tablesOf(box)
    const [cell, plain] = table?.rows[0] ?? []
    expect(cell?.runs?.map(({ text, bold, plain }) => [text, bold, plain])).toEqual([
      ['CR', true, undefined],
      [' and ', false, undefined],
      ['√bSWAP', undefined, true],
      ['\n', undefined, undefined],
      ['next', false, undefined],
    ])
    expect(plain?.runs).toBeUndefined()
    expect(plain?.text).toBe('plain')
  })

  it('writes a formula in a cell with no other look as the math it reads as', () => {
    const box = document.createElement('div')
    box.innerHTML =
      '<table><tr><td><span class="math"><annotation encoding="application/x-tex">\\alpha/2\\pi</annotation></span> (MHz)</td></tr></table>'
    document.body.append(box)
    const cell = tablesOf(box)[0]?.rows[0]?.[0]
    expect(cell?.runs?.map((run) => run.text).join('')).toBe('α/2π (MHz)')
  })

  it('writes a broken cell’s runs as lines of one paragraph, its bold word bold', async () => {
    const xml = await slideXml([
      {
        x: 100,
        y: 100,
        w: 800,
        h: 200,
        r: 0,
        paragraphs: [],
        pictures: [],
        tables: [
          {
            x: 0,
            y: 0,
            w: 800,
            h: 80,
            columns: [800],
            heights: [80],
            rows: [
              [
                {
                  text: 'CR\nnext',
                  runs: [{ text: 'CR', bold: true }, { text: '\n' }, { text: 'next' }],
                  bold: false,
                  align: 'left',
                  fontSize: 24,
                  padding: { top: 4, right: 4, bottom: 4, left: 4 },
                },
              ],
            ],
          },
        ],
      },
    ])
    const cell = /<a:tc>.*?<\/a:tc>/s.exec(xml)?.[0] ?? ''
    expect(cell.match(/<a:p>/g)).toHaveLength(1)
    expect(cell).toContain('<a:br/>')
    expect(cell).toMatch(/<a:rPr[^>]*b="1"[^>]*>.*?<a:t>CR<\/a:t>/s)
  })
})

describe('EXP-002: text after a table or a display formula starts where it is drawn', () => {
  it('starts the text box below the table, with no space above its first paragraph', () => {
    const element = document.createElement('div')
    element.dataset.tag = 'body'
    const held = captioned(element, {
      x: 96,
      y: 324,
      w: 1728,
      h: 600,
      r: 0,
      paragraphs: [paragraph('After the table', 449), paragraph('Next', 10)],
      pictures: [],
      tables: [{ x: 0, y: 0, w: 1728, h: 440, columns: [1728], heights: [440], rows: [] }],
    })
    expect(held.textTop).toBe(449)
    expect(held.paragraphs.map((p) => p.spaceBefore)).toEqual([0, 10])
  })
})

describe('EXP-002: a box drawn on its own ground inside a slot keeps its ground', () => {
  it('measures a slot holding a filled box as its parts, the box one of them', () => {
    const body = document.createElement('div')
    body.className = 'flow slot'
    body.innerHTML =
      '<ul><li>One</li></ul><div class="box koma" data-tag="box" style="background-color: rgb(240, 240, 240)"><p>Note</p></div>'
    document.body.append(body)
    expect(columnParts(body, 1)?.map((part) => [part.element.tagName, part.decoration])).toEqual([
      ['DIV', true],
      ['UL', false],
      ['DIV', false],
    ])
  })

  it('leaves a slot whose boxes draw no ground as one text box', () => {
    const body = document.createElement('div')
    body.className = 'flow slot'
    body.innerHTML = '<p>Text</p><div class="koma" data-tag="figure"><p>Caption</p></div>'
    document.body.append(body)
    expect(columnParts(body, 1)).toBeUndefined()
  })
})

describe('EXP-005: the export says which formulas in text PowerPoint writes as plain text', () => {
  it('counts a root, a fraction and what Unicode cannot raise, not what it can', () => {
    expect(texTextLoses('\\sqrt{\\mathrm{bSWAP}}')).toBe(true)
    expect(texTextLoses('\\frac{1}{2}')).toBe(true)
    expect(texTextLoses('e^{i\\pi}')).toBe(true)
    expect(texTextLoses('T_{2,\\mathrm{echo}}')).toBe(true)
    expect(texTextLoses('\\omega_{01}^{A}')).toBe(false)
    expect(texTextLoses('x_1 + mc^2')).toBe(false)
    expect(texTextLoses('\\lvert\\Delta\\rvert < \\alpha')).toBe(false)
  })

  it('counts them by slide, in running text and in cells', () => {
    const frame = (runs: Paragraph['runs'], cells: Paragraph['runs'] = []): Frame => ({
      x: 0,
      y: 0,
      w: 10,
      h: 10,
      r: 0,
      paragraphs: [{ ...paragraph(''), runs }],
      pictures: [],
      tables: [
        {
          x: 0,
          y: 0,
          w: 1,
          h: 1,
          columns: [1],
          heights: [1],
          rows: [
            [
              {
                text: '',
                runs: cells,
                bold: false,
                align: 'left',
                fontSize: 1,
                padding: { top: 0, right: 0, bottom: 0, left: 0 },
              },
            ],
          ],
        },
      ],
    })
    const found = plainFormulas([
      { frames: [frame([{ text: '√x', plain: true }, { text: 'x₁' }])] },
      { frames: [frame([{ text: 'a' }])] },
      {
        frames: [
          frame(
            [],
            [
              { text: '1/2', plain: true },
              { text: '√y', plain: true },
            ],
          ),
        ],
      },
    ])
    expect(found).toEqual({ count: 3, pages: [1, 3] })
  })
})

describe('LANG-024, EXP-002: a reference in running text is a superscript at its text’s size', () => {
  it('leaves the shrinking to PowerPoint, which draws a superscript smaller itself', async () => {
    const xml = await slideXml([
      {
        x: 100,
        y: 100,
        w: 800,
        h: 120,
        r: 0,
        paragraphs: [
          {
            ...paragraph('Signal'),
            runs: [{ text: 'Signal' }, { text: '[1]', superscript: true }],
          },
        ],
        pictures: [],
      },
    ])
    // 24 px is 18 pt, for the word and for its reference alike.
    expect(xml).toMatch(/<a:rPr[^>]*sz="1800"[^>]*>(?:(?!<\/a:r>).)*<a:t>Signal<\/a:t>/s)
    expect(xml).toMatch(
      /<a:rPr[^>]*sz="1800"[^>]*baseline="30000"[^>]*>(?:(?!<\/a:r>).)*<a:t>\[1\]<\/a:t>/s,
    )
  })
})

describe('EXP-002: a list’s round dot is as large in PowerPoint as on the page', () => {
  it('writes the disc as a "•" half as large again as its text, and a written symbol as it is', async () => {
    const xml = await slideXml([
      {
        x: 100,
        y: 100,
        w: 800,
        h: 300,
        r: 0,
        paragraphs: [
          paragraph('Dotted item', 0, { list: 'bullet' }),
          paragraph('Starred item', 10, { list: 'bullet', bullet: '★' }),
        ],
        pictures: [],
      },
    ])
    expect(xml).toMatch(
      /<a:buSzPct val="150000"\/><a:buChar char="&#x2022;"\/>(?:(?!<\/a:p>).)*<a:t>Dotted item<\/a:t>/s,
    )
    expect(xml).toMatch(
      /<a:buSzPct val="100000"\/><a:buChar char="&#x2605;"\/>(?:(?!<\/a:p>).)*<a:t>Starred item<\/a:t>/s,
    )
    expect(xml).not.toContain('E001')
  })
})

describe('EXP-002: a list’s number stays plain when its text starts in bold', () => {
  it('leads the item with a plain empty run, whose look PowerPoint gives the number', async () => {
    const xml = await slideXml([
      {
        x: 100,
        y: 100,
        w: 800,
        h: 300,
        r: 0,
        paragraphs: [
          {
            ...paragraph('', 0, { list: 'number' }),
            runs: [{ text: 'Bold start', bold: true }, { text: ' and the rest' }],
          },
          {
            ...paragraph('', 10, { list: 'number' }),
            runs: [{ text: 'Plain start' }],
          },
        ],
        pictures: [],
      },
    ])
    const [bold, plain] = [...xml.matchAll(/<a:p>.*?<\/a:p>/gs)].map(([p]) => p)
    const runs = [...(bold ?? '').matchAll(/<a:r>.*?<\/a:r>/gs)].map(([r]) => r)
    // Not bold and not italic: the file's default, as the library writes a plain run.
    expect(runs[0]).not.toMatch(/\b[bi]="1"/)
    expect(runs[0]).toContain('<a:t>​</a:t>')
    expect(runs[1]).toMatch(/<a:rPr[^>]*\bb="1"[^>]*>(?:(?!<\/a:r>).)*<a:t>Bold start<\/a:t>/s)
    // An item that starts plain is written as it is.
    expect(plain).not.toContain('​')
    expect(bold).toContain('<a:buAutoNum')
  })
})

describe('LYT-005 EXP-002: a nested counted list keeps its letters and roman numerals', () => {
  it('writes each level’s counter style as PowerPoint’s numbering', async () => {
    const xml = await slideXml([
      {
        x: 100,
        y: 100,
        w: 800,
        h: 300,
        r: 0,
        paragraphs: [
          paragraph('Top item', 0, { list: 'number', bullet: 'decimal' }),
          paragraph('Lettered item', 10, { list: 'number', bullet: 'lower-alpha', level: 1 }),
          paragraph('Roman item', 10, { list: 'number', bullet: 'lower-roman', level: 2 }),
        ],
        pictures: [],
      },
    ])
    const types = [...xml.matchAll(/<a:buAutoNum type="([^"]+)"/g)].map(([, type]) => type)
    expect(types).toEqual(['arabicPeriod', 'alphaLcPeriod', 'romanLcPeriod'])
  })
})

describe('EXP-002: struck text stays struck in PowerPoint', () => {
  it('reads a struck run, and struck bold, italic and linked text inside it, as struck', () => {
    const box = document.createElement('div')
    box.innerHTML =
      // jsdom has no browser stylesheet: give `del` the line it is drawn with on the slide.
      '<style>del { text-decoration-line: line-through }</style><table><tr><td>kept <del>gone <strong>bold</strong> <em>slant</em> <a href="https://example.com/">link</a></del></td></tr></table>'
    document.body.append(box)
    const cell = tablesOf(box)[0]?.rows[0]?.[0]
    expect(
      cell?.runs
        ?.filter((run) => run.text.trim())
        .map(({ text, strike, bold, link }) => [text.trim(), strike, bold, Boolean(link)]),
    ).toEqual([
      ['kept', undefined, false, false],
      ['gone', true, false, false],
      ['bold', true, true, false],
      ['slant', true, false, false],
      ['link', true, false, true],
    ])
  })

  it('writes a struck run as a single strike, in running text and in a cell', async () => {
    const xml = await slideXml([
      {
        x: 100,
        y: 100,
        w: 800,
        h: 300,
        r: 0,
        paragraphs: [
          {
            ...paragraph('kept'),
            runs: [
              { text: 'kept' },
              { text: 'gone', strike: true, bold: true },
              { text: 'link', strike: true, link: { url: 'https://example.com/' } },
            ],
          },
        ],
        pictures: [],
        tables: [
          {
            x: 0,
            y: 120,
            w: 800,
            h: 80,
            columns: [800],
            heights: [80],
            rows: [
              [
                {
                  text: 'cell',
                  runs: [{ text: 'cell', strike: true }],
                  bold: false,
                  align: 'left',
                  fontSize: 24,
                  padding: { top: 4, right: 4, bottom: 4, left: 4 },
                },
              ],
            ],
          },
        ],
      },
    ])
    const run = (text: string) =>
      new RegExp(`<a:rPr[^>]*>(?:(?!</a:r>).)*<a:t>${text}</a:t>`, 's').exec(xml)?.[0] ?? ''
    expect(run('kept')).not.toContain('strike=')
    expect(run('gone')).toMatch(
      /<a:rPr[^>]*b="1"[^>]*strike="sngStrike"|<a:rPr[^>]*strike="sngStrike"[^>]*b="1"/,
    )
    expect(run('link')).toMatch(/<a:rPr[^>]*strike="sngStrike"/)
    expect(run('link')).toContain('<a:hlinkClick')
    expect(run('cell')).toMatch(/<a:rPr[^>]*strike="sngStrike"/)
  })
})
