import { describe, expect, it } from 'vitest'
import { readText } from '../../core/lang/text'
import { emitKoma } from '../emit'
import { ImporterRegistry } from '../registry'
import { slotInferenceFor } from '../slot-planner'
import { lengthMm } from './common'
import { readOdp } from './odp'
import { minimalOdp, odpContent, PNG } from './office-fixtures.test-util'

const errors = (source: string) =>
  readText(source).findings.filter((finding) => finding.level === 'error')

const read = (bytes: Uint8Array, name = 'talk.odp') => readOdp({ name, bytes })

const STYLES =
  '<style:style style:name="T1" style:family="text"><style:text-properties fo:font-weight="bold"/></style:style>' +
  '<style:style style:name="T2" style:family="text"><style:text-properties fo:font-style="italic" style:text-underline-style="solid"/></style:style>' +
  '<text:list-style style:name="L1"><text:list-level-style-number text:level="1"/></text:list-style>'

const frame = (attrs: string, inner: string) =>
  `<draw:frame ${attrs} svg:x="2.8cm" svg:y="1.575cm" svg:width="14cm" svg:height="3.15cm">${inner}</draw:frame>`

const PAGES =
  `<draw:page draw:name="One" draw:master-page-name="Default">` +
  frame(
    'presentation:class="title"',
    '<draw:text-box><text:p>Lantern Moths</text:p></draw:text-box>',
  ) +
  frame(
    'presentation:class="outline"',
    '<draw:text-box><text:list><text:list-item><text:p>Wings</text:p><text:list><text:list-item><text:p>Dusty</text:p></text:list-item></text:list></text:list-item><text:list-item><text:p>Antennae</text:p></text:list-item></text:list>' +
      '<text:list text:style-name="L1"><text:list-item><text:p>First</text:p></text:list-item></text:list></draw:text-box>',
  ) +
  `<presentation:notes><draw:frame presentation:class="notes"><draw:text-box><text:p>Speak slowly.</text:p><text:p>Then pause.</text:p></draw:text-box></draw:frame></presentation:notes>` +
  `</draw:page>` +
  `<draw:page draw:name="Two" draw:master-page-name="Default">` +
  frame(
    '',
    '<draw:text-box><text:p><text:span text:style-name="T1">Bold</text:span> and<text:s/><text:span text:style-name="T2">soft</text:span> <text:a xlink:href="https://example.com/moths">here</text:a><text:line-break/>next</text:p></draw:text-box>',
  ) +
  frame('', '<draw:image xlink:href="Pictures/moth.png"/><svg:desc>A moth</svg:desc>') +
  frame(
    '',
    '<table:table><table:table-row><table:table-cell><text:p>Moth</text:p></table:table-cell><table:table-cell><text:p>Count</text:p></table:table-cell></table:table-row><table:table-row><table:table-cell><text:p>Luna</text:p></table:table-cell><table:covered-table-cell/></table:table-row></table:table>',
  ) +
  `</draw:page>`

describe('IO-014: OpenDocument presentations read into the imported form', () => {
  it('IO-014: pages, proportions, title, lists, marks, links, boxes, pictures, tables and notes', async () => {
    const deck = await read(
      await minimalOdp(odpContent(PAGES, STYLES), { 'Pictures/moth.png': PNG }),
    )
    expect(deck.format.id).toBe('odp')
    expect(deck.metadata).toMatchObject({ title: 'Lantern Moths', author: 'Ada Fictional' })
    const ratio = deck.metadata.aspectRatio
    expect(ratio && ratio.width / ratio.height).toBeCloseTo(16 / 9, 3)
    const [one, two] = deck.slides
    expect(one?.elements).toEqual([
      { kind: 'heading', level: 1, text: [{ text: 'Lantern Moths' }] },
      {
        kind: 'list',
        ordered: false,
        items: [
          {
            text: [{ text: 'Wings' }],
            children: { kind: 'list', ordered: false, items: [{ text: [{ text: 'Dusty' }] }] },
          },
          { text: [{ text: 'Antennae' }] },
        ],
      },
      { kind: 'list', ordered: true, items: [{ text: [{ text: 'First' }] }] },
    ])
    expect(one?.notes).toBe('Speak slowly.\n\nThen pause.')
    const [box, picture, table] = two?.elements ?? []
    expect(box).toEqual({
      kind: 'box',
      frame: { x: 10, y: 10, w: 50, h: 20 },
      elements: [
        {
          kind: 'paragraph',
          text: [
            { text: 'Bold', bold: true },
            { text: ' and' },
            { text: ' ' },
            { text: 'soft', italic: true, underline: true },
            { text: ' ' },
            { text: 'here', link: 'https://example.com/moths' },
            { text: '\n' },
            { text: 'next' },
          ],
        },
      ],
    })
    expect(picture).toMatchObject({
      kind: 'box',
      elements: [{ kind: 'image', asset: 'Pictures/moth.png', alt: 'A moth' }],
    })
    expect(table).toEqual({
      kind: 'table',
      header: [[{ text: 'Moth' }], [{ text: 'Count' }]],
      rows: [[[{ text: 'Luna' }], []]],
    })
    expect(deck.assets).toEqual([
      { id: 'Pictures/moth.png', name: 'moth.png', bytes: PNG, mediaType: 'image/png' },
    ])
    expect(deck.warnings).toEqual([])

    const { source, assets } = emitKoma(deck)
    expect(errors(source)).toEqual([])
    expect(source).toContain('# Lantern Moths')
    expect(source).toContain('[box x=10% y=10% w=50% h=20%:')
    expect(source).toContain('![A moth](assets/moth.png)')
    expect([...assets.keys()]).toEqual(['assets/moth.png'])
  })

  it('IO-014: charts, video, shapes without text, animations and unsafe links are warnings with their page', async () => {
    const page =
      `<draw:page draw:name="Only">` +
      frame('', '<draw:object xlink:href="./Object 1"/>') +
      frame('', '<draw:plugin xlink:href="clip.mp4"/>') +
      '<draw:rect svg:x="0cm" svg:y="0cm" svg:width="1cm" svg:height="1cm"/>' +
      '<draw:custom-shape svg:x="1cm" svg:y="1cm" svg:width="2cm" svg:height="2cm"><text:p>Labelled</text:p></draw:custom-shape>' +
      frame('', '<draw:image xlink:href="https://example.com/far.png"/>') +
      frame('', '<draw:image xlink:href="Pictures/old.wmf"/>') +
      frame(
        '',
        '<draw:text-box><text:p><text:a xlink:href="file:///etc/hosts">local</text:a></text:p></draw:text-box>',
      ) +
      '<anim:par/></draw:page>'
    const deck = await read(
      await minimalOdp(odpContent(`<draw:page draw:name="Empty"/>${page}`), {
        'Pictures/old.wmf': 'fictional',
      }),
    )
    expect(deck.warnings.map(({ page, summary }) => [page, summary])).toEqual([
      [2, 'Charts and embedded objects are left out'],
      [2, 'Video and audio are left out'],
      [2, 'Drawn shapes without text are left out'],
      [2, 'The picture https://example.com/far.png is linked, not carried'],
      [2, 'A .wmf picture is left out'],
      [2, 'A link that is not to the web or mail is left out'],
      [2, 'Animations are left out'],
    ])
    expect(deck.slides[1]?.elements).toMatchObject([
      { kind: 'box', elements: [{ kind: 'paragraph', text: [{ text: 'Labelled' }] }] },
      { kind: 'box', elements: [{ kind: 'paragraph', text: [{ text: 'local' }] }] },
    ])
    const { source } = emitKoma(deck)
    expect(errors(source)).toEqual([])
  })

  it('IO-014: lengths in every ODF unit become millimetres', () => {
    expect(lengthMm('2.54cm')).toBeCloseTo(25.4)
    expect(lengthMm('1in')).toBeCloseTo(25.4)
    expect(lengthMm('72pt')).toBeCloseTo(25.4)
    expect(lengthMm('96px')).toBeCloseTo(25.4)
    expect(lengthMm('6pc')).toBeCloseTo(25.4)
    expect(lengthMm('12')).toBeNaN()
  })

  it('IO-014: the registry takes an OpenDocument presentation by its name or its mimetype', async () => {
    const bytes = await minimalOdp(odpContent('<draw:page/>'))
    const importers = new ImporterRegistry()
    expect(importers.byName('Talk.ODP')?.id).toBe('odp')
    expect(importers.detect({ name: 'talk.odp', bytes })?.id).toBe('odp')
    expect(importers.detect({ name: 'renamed.zip', bytes })?.id).toBe('odp')
    expect((await importers.read({ name: 'talk.odp', bytes })).slides).toHaveLength(1)
  })
})

describe('IO-015: OpenDocument presentations are read without trusting them', () => {
  it('IO-015: repeated spaces are capped for the whole file, so a small file cannot grow large', async () => {
    const many = '<text:s text:c="1000000"/>'.repeat(50)
    const content = odpContent(
      `<draw:page>${frame('', `<draw:text-box><text:p>a${many}b</text:p></draw:text-box>`)}</draw:page>`,
    )
    const deck = await read(await minimalOdp(content))
    const box = deck.slides[0]?.elements[0]
    const text =
      box?.kind === 'box' && box.elements[0]?.kind === 'paragraph' ? box.elements[0].text : []
    const length = text.map((run) => run.text).join('').length
    expect(length).toBeGreaterThan(50)
    // The budget, then one space per element, as the markup itself costs.
    expect(length).toBeLessThanOrEqual(100_000 + 50 + 2)
  })

  it('IO-015: a password-protected, damaged or entity-declaring presentation is refused clearly', async () => {
    const encrypted = await minimalOdp(odpContent('<draw:page/>'), {
      'META-INF/manifest.xml':
        '<?xml version="1.0"?><manifest:manifest xmlns:manifest="urn:oasis:names:tc:opendocument:xmlns:manifest:1.0"><manifest:file-entry manifest:full-path="content.xml"><manifest:encryption-data/></manifest:file-entry></manifest:manifest>',
    })
    await expect(read(encrypted)).rejects.toMatchObject({
      reason: 'unreadable',
      message: expect.stringContaining('password-protected'),
    })
    await expect(read(await minimalOdp('<office:document-content'))).rejects.toMatchObject({
      reason: 'unreadable',
    })
    const entity = await minimalOdp(
      '<?xml version="1.0"?><!DOCTYPE x [<!ENTITY e "boom">]><office:document-content>&e;</office:document-content>',
    )
    await expect(read(entity)).rejects.toMatchObject({ reason: 'unsafe-archive' })
    await expect(read(new TextEncoder().encode('not an archive'))).rejects.toMatchObject({
      reason: 'unreadable',
    })
  })

  it('IO-014 IO-021: placeholder frames are recorded with their role and place for slot inference', async () => {
    const at = (x: number, w: number) =>
      `svg:x="${x}cm" svg:y="3.15cm" svg:width="${w}cm" svg:height="9.45cm"`
    const pages =
      '<draw:page>' +
      `<draw:frame presentation:class="title" ${at(1.4, 25.2)}><draw:text-box><text:p>Two Fens</text:p></draw:text-box></draw:frame>` +
      `<draw:frame presentation:class="outline" ${at(1.4, 12)}><draw:text-box><text:list><text:list-item><text:p>Reeds</text:p></text:list-item></text:list></draw:text-box></draw:frame>` +
      `<draw:frame presentation:class="graphic" ${at(14.6, 12)}><draw:image xlink:href="Pictures/moth.png"/></draw:frame>` +
      `<draw:frame ${at(1.4, 4)}><draw:text-box><text:p>Free</text:p></draw:text-box></draw:frame>` +
      '</draw:page>' +
      '<draw:page>' +
      `<draw:frame presentation:class="title" ${at(1.4, 25.2)}><draw:text-box><text:p>Lantern Moths</text:p></draw:text-box></draw:frame>` +
      `<draw:frame presentation:class="subtitle" ${at(1.4, 25.2)}><draw:text-box><text:p>Ada Fictional</text:p></draw:text-box></draw:frame>` +
      '</draw:page>'
    const deck = await read(await minimalOdp(odpContent(pages), { 'Pictures/moth.png': PNG }))
    const [columns, cover] = deck.slides
    expect(cover?.placeholders?.map((run) => run.role)).toEqual(['title', 'subtitle'])
    expect(columns?.placeholders?.map(({ role, start, count }) => [role, start, count])).toEqual([
      ['title', 0, 1],
      ['body', 1, 1],
      ['picture', 2, 1],
    ])
    expect(columns?.placeholders?.[1]?.frame?.x).toBeCloseTo(5, 3)
    expect(columns?.elements[3]?.kind).toBe('box')
    const { source, warnings } = emitKoma(deck, { inferSlots: slotInferenceFor(deck) })
    expect(source).toContain(
      '[title: Two Fens]\n\n[main:\n  [col:\n    - Reeds\n  ]\n  [col:\n    ![](assets/moth.png)\n  ]\n]\n\n[box x=5%',
    )
    expect(source).toContain(
      '---\nlayout: cover\n---\n\n[title: Lantern Moths]\n\n[authors: Ada Fictional]',
    )
    expect(warnings).toEqual([])
    expect(errors(source)).toEqual([])
  })
})
