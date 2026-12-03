import { describe, expect, it } from 'vitest'
import { readText } from '../../core/lang/text'
import { emitKoma } from '../emit'
import type { ImportedDeck, ImportedElement } from '../ir'
import { ImporterRegistry } from '../registry'
import { ZIP_LIMITS } from '../zip'
import { generatedPptx, minimalPptx, PNG, plannedPptx, slideXml } from './office-fixtures.test-util'
import { readPptx } from './pptx'

const errors = (source: string) =>
  readText(source).findings.filter((finding) => finding.level === 'error')

const read = (bytes: Uint8Array, name = 'deck.pptx') => readPptx({ name, bytes })

const textBox = (body: string, x = 1219200, y = 685800) =>
  `<p:sp><p:nvSpPr><p:cNvPr id="2" name="Box"/><p:cNvSpPr txBox="1"/><p:nvPr/></p:nvSpPr><p:spPr><a:xfrm><a:off x="${x}" y="${y}"/><a:ext cx="6096000" cy="1371600"/></a:xfrm></p:spPr><p:txBody><a:bodyPr/>${body}</p:txBody></p:sp>`
const placeholder = (type: string, body: string) =>
  `<p:sp><p:nvSpPr><p:cNvPr id="3" name="P"/><p:cNvSpPr/><p:nvPr><p:ph type="${type}"/></p:nvPr></p:nvSpPr><p:spPr/><p:txBody><a:bodyPr/>${body}</p:txBody></p:sp>`
const para = (text: string, pPr = '') =>
  `<a:p>${pPr}<a:r><a:rPr lang="en-US"/><a:t>${text}</a:t></a:r></a:p>`
const graphic = (uri: string, inner = '') =>
  `<p:graphicFrame><p:nvGraphicFramePr><p:cNvPr id="4" name="G"/><p:cNvGraphicFramePr/><p:nvPr/></p:nvGraphicFramePr><p:xfrm><a:off x="0" y="0"/><a:ext cx="1" cy="1"/></p:xfrm><a:graphic><a:graphicData uri="${uri}">${inner}</a:graphicData></a:graphic></p:graphicFrame>`

function kinds(elements: readonly ImportedElement[]): string[] {
  return elements.map((element) => element.kind)
}

describe('IO-013: PowerPoint files read into the imported form', () => {
  it('IO-013: a deck PptxGenJS wrote keeps its order, proportions, title, lists, text, table, picture and notes', async () => {
    const deck = await read(await generatedPptx())
    expect(deck.format.id).toBe('pptx')
    expect(deck.metadata).toMatchObject({
      title: 'Tide Pools of Wren Island',
      author: 'Ada Fictional',
    })
    const ratio = deck.metadata.aspectRatio
    expect(ratio && ratio.width / ratio.height).toBeCloseTo(16 / 9, 2)
    expect(deck.slides).toHaveLength(2)
    const [cover, second] = deck.slides
    expect(cover?.elements[0]).toEqual({
      kind: 'heading',
      level: 1,
      text: [{ text: 'Tide Pools' }],
    })
    const list = cover?.elements[1]
    expect(list?.kind).toBe('list')
    if (list?.kind !== 'list') return
    expect(list.items.map((item) => item.text.map((run) => run.text).join(''))).toEqual([
      'Anemones',
      'Barnacles',
    ])
    expect(list.items[0]?.children?.items[0]?.text).toEqual([{ text: 'Green ones' }])
    expect(cover?.notes).toBe('Welcome the fictional audience.')

    expect(kinds(second?.elements ?? [])).toEqual(['box', 'table', 'box'])
    const [box, table, picture] = second?.elements ?? []
    if (box?.kind !== 'box' || table?.kind !== 'table' || picture?.kind !== 'box') return
    expect(box.frame.x).toBeCloseTo(10, 1)
    expect(box.frame.y).toBeCloseTo((1 / 5.625) * 100, 1)
    expect(box.elements[0]).toEqual({
      kind: 'paragraph',
      text: [
        { text: 'Bold', bold: true },
        { text: ' and ' },
        { text: 'italic', italic: true },
        { text: ' with a ' },
        { text: 'link', link: 'https://example.com/pools' },
      ],
    })
    expect(table.header).toEqual([[{ text: 'Creature' }], [{ text: 'Count' }]])
    expect(table.rows).toEqual([[[{ text: 'Crab' }], [{ text: '3' }]]])
    expect(picture.elements[0]).toMatchObject({ kind: 'image', alt: 'A pebble' })
    expect(deck.assets).toHaveLength(1)
    expect(deck.assets[0]?.bytes).toEqual(PNG)
    expect(deck.assets[0]?.mediaType).toBe('image/png')
  })

  it('IO-013: the emitted Koma has no errors and names its picture under assets/', async () => {
    const { source, assets, warnings } = emitKoma(await read(await generatedPptx()))
    expect(errors(source)).toEqual([])
    expect(source).toContain('size: 16:9')
    expect(source).toContain('# Tide Pools')
    expect(source).toContain('[box x=10% y=17.78%')
    expect(source).toContain('**Bold** and *italic* with a [link](https://example.com/pools)')
    expect(source).toContain('"""\nWelcome the fictional audience.\n"""')
    expect([...assets.keys()]).toEqual([expect.stringMatching(/^assets\/[\w-]+\.png$/)])
    expect(source).toContain(`![A pebble](${[...assets.keys()][0]})`)
    expect(warnings.filter((warning) => warning.kind !== 'metadata')).toEqual([])
  })

  it('IO-013: body placeholders are lists unless a bullet is off; free boxes only list set bullets; groups move their children', async () => {
    const bytes = await minimalPptx([
      {
        xml: slideXml(
          placeholder(
            'ctrTitle',
            `${para('Kelp')}<a:p><a:r><a:t>Forests</a:t></a:r><a:br/><a:r><a:t>at dusk</a:t></a:r></a:p>`,
          ) +
            placeholder('subTitle', para('A fictional survey')) +
            placeholder(
              'body',
              para('One') +
                para('Two', '<a:pPr lvl="1"/>') +
                para('Plain', '<a:pPr><a:buNone/></a:pPr>'),
            ) +
            textBox(
              para('Step', '<a:pPr><a:buAutoNum type="arabicPeriod"/></a:pPr>') + para('Aside'),
            ) +
            `<p:grpSp><p:nvGrpSpPr><p:cNvPr id="9" name="G"/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr><a:xfrm><a:off x="6096000" y="3429000"/><a:ext cx="1219200" cy="685800"/><a:chOff x="0" y="0"/><a:chExt cx="2438400" cy="1371600"/></a:xfrm></p:grpSpPr>${textBox(para('Grouped'), 0, 0)}</p:grpSp>` +
            placeholder('sldNum', para('7')),
        ),
      },
    ])
    const [slide] = (await read(bytes)).slides
    const elements = slide?.elements ?? []
    expect(kinds(elements)).toEqual(['heading', 'paragraph', 'list', 'paragraph', 'box', 'box'])
    expect(elements[0]).toMatchObject({
      text: [
        { text: 'Kelp' },
        { text: '\n' },
        { text: 'Forests' },
        { text: '\n' },
        { text: 'at dusk' },
      ],
    })
    const [, , list, plain, box, grouped] = elements
    expect(list).toMatchObject({
      ordered: false,
      items: [{ text: [{ text: 'One' }], children: { items: [{ text: [{ text: 'Two' }] }] } }],
    })
    expect(plain).toEqual({ kind: 'paragraph', text: [{ text: 'Plain' }] })
    expect(box).toMatchObject({
      elements: [{ kind: 'list', ordered: true }, { kind: 'paragraph' }],
    })
    expect(grouped).toMatchObject({ frame: { x: 50, y: 50, w: 25, h: 10 } })
  })

  it('IO-013, IO-023: what has no Koma form is left out and warned about with its page and code', async () => {
    const pic = (rel: string, nvPr = '') =>
      `<p:pic><p:nvPicPr><p:cNvPr id="5" name="Pic" descr="Fictional"/><p:cNvPicPr/><p:nvPr>${nvPr}</p:nvPr></p:nvPicPr><p:blipFill><a:blip r:embed="${rel}"/></p:blipFill><p:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="100" cy="100"/></a:xfrm></p:spPr></p:pic>`
    const bytes = await minimalPptx(
      [
        { xml: slideXml(textBox(para('Fine'))) },
        {
          xml: slideXml(
            graphic('http://schemas.openxmlformats.org/drawingml/2006/diagram') +
              graphic('http://schemas.openxmlformats.org/drawingml/2006/chart') +
              pic('rId1', '<a:videoFile r:link="rId2"/>') +
              pic('rId3') +
              pic('rId4') +
              `<p:sp><p:nvSpPr><p:cNvPr id="6" name="Star"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr><p:spPr><a:prstGeom prst="star5"/><a:effectLst><a:outerShdw/></a:effectLst></p:spPr></p:sp>` +
              textBox(
                `<a:p><a:r><a:rPr><a:hlinkClick r:id="rId5"/></a:rPr><a:t>run</a:t></a:r></a:p>`,
              ),
            '<p:transition/><p:timing><p:tnLst><p:par/></p:tnLst></p:timing>',
          ),
          rels: [
            ['rId1', 'image', '../media/poster.png'],
            ['rId2', 'video', 'https://example.com/clip.mp4', true],
            ['rId3', 'image', '../media/drawing.emf'],
            ['rId4', 'image', 'https://example.com/far.png', true],
            ['rId5', 'hyperlink', 'javascript:alert(1)', true],
          ],
        },
      ],
      { 'ppt/media/poster.png': PNG, 'ppt/media/drawing.emf': 'fictional' },
    )
    const deck = await read(bytes)
    expect(deck.warnings.every((warning) => warning.page === 2)).toBe(true)
    expect(deck.warnings.map((warning) => warning.summary)).toEqual([
      'SmartArt diagrams are left out',
      'Charts are left out; their data is not carried',
      'Video and audio are left out',
      'A .emf picture is left out',
      'The picture https://example.com/far.png is linked, not carried',
      'Shape effects (shadow, glow, 3-D) are left out',
      'Drawn shapes without text are left out',
      'A link that is not to the web or mail is left out',
      'Animations are left out',
      'The slide transition is left out',
    ])
    // Each with the code KomaDocs words it by (IO-023).
    expect(deck.warnings.map((warning) => warning.code)).toEqual([
      'smartart',
      'charts',
      'media',
      'picture-type',
      'picture-linked-left-out',
      'shape-effects',
      'shapes-without-text',
      'link-not-web',
      'animations',
      'transition',
    ])
    expect(deck.assets).toEqual([])
    const box = deck.slides[1]?.elements[0]
    expect(box).toMatchObject({
      kind: 'box',
      elements: [{ kind: 'paragraph', text: [{ text: 'run' }] }],
    })
    const { source, warnings } = emitKoma(deck)
    expect(errors(source)).toEqual([])
    expect(warnings).toHaveLength(deck.warnings.length)
  })

  it('IO-013: a slide that cannot be read is an empty page and a warning; the rest still reads', async () => {
    const bytes = await minimalPptx([
      { xml: slideXml(textBox(para('First'))) },
      { xml: '<p:sld><unclosed>' },
      { xml: slideXml(textBox(para('Third'))) },
    ])
    const deck = await read(bytes)
    expect(deck.slides.map((slide) => slide.elements.length)).toEqual([1, 0, 1])
    expect(deck.warnings).toEqual([expect.objectContaining({ kind: 'unreadable', page: 2 })])
  })

  it('IO-013: the registry detects PowerPoint by its archive, under any name, and reads it lazily', async () => {
    const importers = new ImporterRegistry()
    const bytes = await minimalPptx([{ xml: slideXml(textBox(para('Hi'))) }])
    expect(importers.byName('Deck.PPTX')?.id).toBe('pptx')
    expect(importers.detect({ name: 'renamed.bin', bytes })?.id).toBe('pptx')
    expect(
      importers.detect({ name: 'deck.pptx', bytes: new TextEncoder().encode('no') }),
    ).toBeUndefined()
    const deck: ImportedDeck = await importers.read({ name: 'deck.pptx', bytes })
    expect(deck.slides).toHaveLength(1)
  })
})

describe('IO-015: PowerPoint files are read without trusting them', () => {
  it('IO-015: a part declaring a document type refuses the whole file, before any entity is expanded', async () => {
    const laughs =
      '<?xml version="1.0"?><!DOCTYPE lolz [<!ENTITY lol "lol"><!ENTITY lol2 "&lol;&lol;&lol;&lol;">]><p:sld xmlns:p="x">&lol2;</p:sld>'
    const external =
      '<?xml version="1.0"?><!DOCTYPE p:sld [<!ENTITY xxe SYSTEM "file:///etc/passwd">]><p:sld xmlns:p="x">&xxe;</p:sld>'
    for (const xml of [laughs, external]) {
      const bytes = await minimalPptx([{ xml: slideXml(textBox(para('Fine'))) }, { xml }])
      await expect(read(bytes)).rejects.toMatchObject({ reason: 'unsafe-archive' })
    }
  })

  it('IO-015: an encrypted file, which is an OLE compound file, and a damaged one are clear refusals', async () => {
    const ole = new Uint8Array(512)
    ole.set([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1])
    const importers = new ImporterRegistry()
    expect(importers.detect({ name: 'secret.pptx', bytes: ole })?.id).toBe('pptx')
    await expect(importers.read({ name: 'secret.pptx', bytes: ole })).rejects.toMatchObject({
      name: 'ImportError',
      reason: 'unreadable',
      message: expect.stringContaining('password-protected'),
    })
    const good = await minimalPptx([{ xml: slideXml(textBox(para('Fine'))) }])
    const truncated = good.slice(0, good.length - 30)
    await expect(read(truncated)).rejects.toMatchObject({ reason: 'unreadable' })
    const damaged = good.slice()
    // Corrupt the compressed data of every entry while its directory stays readable.
    for (let at = 60; at < damaged.length / 2; at += 7) damaged[at] = 0xff
    await expect(read(damaged)).rejects.toMatchObject({ name: 'ImportError' })
    const noPresentation = await minimalPptx([], { 'ppt/presentation.xml': '<other/>' })
    await expect(read(noPresentation)).rejects.toMatchObject({ reason: 'unreadable' })
  })

  it('IO-011 IO-015: a ZIP bomb and a path that leaves the archive refuse a presentation', async () => {
    const bomb = await minimalPptx([{ xml: slideXml(textBox(para('x'.repeat(300_000)))) }])
    const { openZip } = await import('../zip')
    await expect(
      openZip(bomb, { ...ZIP_LIMITS, entryBytes: 100_000 }).then((zip) =>
        zip.read('ppt/slides/slide1.xml'),
      ),
    ).rejects.toMatchObject({ reason: 'unsafe-archive' })
    const escaping = await minimalPptx([{ xml: slideXml('') }], { '../escape.xml': '<x/>' })
    await expect(read(escaping)).rejects.toMatchObject({ reason: 'unsafe-archive' })
  })

  it('IO-013 IO-021: placeholders keep their role, and the place their layout or master gives them', async () => {
    const deck = await read(await plannedPptx())
    const runs = deck.slides.map((slide) =>
      slide.placeholders?.map(({ role, start, count }) => `${role}@${start}+${count}`),
    )
    expect(runs).toEqual([
      ['title@0+1', 'subtitle@1+3'],
      ['title@0+1', 'body@1+1', 'body@2+1'],
      ['title@0+1', 'picture@1+1'],
      ['body@0+1', 'body@1+1'],
    ])
    expect(deck.slides.map((slide) => slide.sourceLayout)).toEqual([
      'title',
      'twoObj',
      'picTx',
      undefined,
    ])
    const [, two, picture, unplaced] = deck.slides
    // By index from the layout; the title by its type.
    expect(two?.placeholders?.[1]?.frame).toMatchObject({ x: 5, w: 43 })
    expect(two?.placeholders?.[2]?.frame).toMatchObject({ x: 52, w: 43 })
    expect(two?.placeholders?.[0]?.frame?.y).toBeCloseTo(5, 6)
    expect(picture?.elements[1]).toMatchObject({ kind: 'image', alt: 'A fictional reef' })
    // A slide without a layout has no places to inherit.
    expect(unplaced?.placeholders?.every((run) => run.frame === undefined)).toBe(true)
  })
})
