/**
 * Fictional presentation files for the reader tests (IO-013, IO-014): PowerPoint written by
 * PptxGenJS, and minimal OpenXML and OpenDocument archives built here with JSZip.
 */
import JSZip from 'jszip'
import PptxGenJS from 'pptxgenjs'

/** A 1 × 1 transparent PNG. */
export const PNG = Uint8Array.from(
  atob(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==',
  ),
  (char) => char.charCodeAt(0),
)
const PNG_DATA = `image/png;base64,${btoa(String.fromCharCode(...PNG))}`

/** A deck PptxGenJS writes: placeholders, a free text box, a table, a picture and notes. */
export async function generatedPptx(): Promise<Uint8Array> {
  const pptx = new PptxGenJS()
  pptx.layout = 'LAYOUT_16x9'
  pptx.title = 'Tide Pools of Wren Island'
  pptx.author = 'Ada Fictional'
  pptx.defineSlideMaster({
    title: 'FICTION',
    objects: [
      {
        placeholder: {
          options: { name: 'title', type: 'title', x: 0.5, y: 0.3, w: 9, h: 1 },
          text: '',
        },
      },
      {
        placeholder: {
          options: { name: 'body', type: 'body', x: 0.5, y: 1.5, w: 9, h: 3.5 },
          text: '',
        },
      },
    ],
  })
  const cover = pptx.addSlide({ masterName: 'FICTION' })
  cover.addText('Tide Pools', { placeholder: 'title' })
  cover.addText(
    [
      { text: 'Anemones', options: { bullet: true } },
      { text: 'Green ones', options: { bullet: { indent: 18 }, indentLevel: 1 } },
      { text: 'Barnacles', options: { bullet: true } },
    ],
    { placeholder: 'body' },
  )
  cover.addNotes('Welcome the fictional audience.')
  const second = pptx.addSlide()
  second.addText(
    [
      { text: 'Bold', options: { bold: true } },
      { text: ' and ' },
      { text: 'italic', options: { italic: true } },
      { text: ' with a ' },
      { text: 'link', options: { hyperlink: { url: 'https://example.com/pools' } } },
    ],
    { x: 1, y: 1, w: 4, h: 1 },
  )
  second.addTable(
    [
      [{ text: 'Creature' }, { text: 'Count' }],
      [{ text: 'Crab' }, { text: '3' }],
    ],
    { x: 1, y: 2.5, w: 6 },
  )
  second.addImage({ data: PNG_DATA, x: 7, y: 1, w: 2, h: 2, altText: 'A pebble' })
  return (await pptx.write({ outputType: 'uint8array' })) as Uint8Array
}

const PML = 'http://schemas.openxmlformats.org/presentationml/2006/main'
const DML = 'http://schemas.openxmlformats.org/drawingml/2006/main'
const REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships'
const PKG = 'http://schemas.openxmlformats.org/package/2006/relationships'

const rels = (entries: readonly [string, string, string, boolean?][]) =>
  `<?xml version="1.0"?><Relationships xmlns="${PKG}">${entries
    .map(
      ([id, type, target, external]) =>
        `<Relationship Id="${id}" Type="${REL}/${type}" Target="${target}"${external ? ' TargetMode="External"' : ''}/>`,
    )
    .join('')}</Relationships>`

/** A slide's shape tree, written into a minimal slide part. */
export const slideXml = (shapes: string, after = '') =>
  `<?xml version="1.0" encoding="UTF-8"?><p:sld xmlns:p="${PML}" xmlns:a="${DML}" xmlns:r="${REL}"><p:cSld><p:spTree>${shapes}</p:spTree></p:cSld>${after}</p:sld>`

export interface MinimalSlide {
  readonly xml: string
  /** Relationships of the slide: id, type suffix, target. */
  readonly rels?: readonly [string, string, string, boolean?][]
}

/** Minimal OpenXML: a presentation of 16:9 slides with the given parts added. */
export async function minimalPptx(
  slides: readonly MinimalSlide[],
  extra: Record<string, string | Uint8Array> = {},
): Promise<Uint8Array> {
  const zip = new JSZip()
  zip.file(
    '[Content_Types].xml',
    '<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"/>',
  )
  zip.file('_rels/.rels', rels([['rId1', 'officeDocument', 'ppt/presentation.xml']]))
  zip.file(
    'ppt/presentation.xml',
    `<?xml version="1.0"?><p:presentation xmlns:p="${PML}" xmlns:r="${REL}"><p:sldIdLst>${slides
      .map((_, index) => `<p:sldId id="${256 + index}" r:id="rId${index + 1}"/>`)
      .join('')}</p:sldIdLst><p:sldSz cx="12192000" cy="6858000"/></p:presentation>`,
  )
  zip.file(
    'ppt/_rels/presentation.xml.rels',
    rels(slides.map((_, index) => [`rId${index + 1}`, 'slide', `slides/slide${index + 1}.xml`])),
  )
  slides.forEach((slide, index) => {
    zip.file(`ppt/slides/slide${index + 1}.xml`, slide.xml)
    if (slide.rels) zip.file(`ppt/slides/_rels/slide${index + 1}.xml.rels`, rels(slide.rels))
  })
  for (const [name, data] of Object.entries(extra)) zip.file(name, data)
  return zip.generateAsync({ type: 'uint8array', compression: 'DEFLATE' })
}

const ODF = {
  office: 'urn:oasis:names:tc:opendocument:xmlns:office:1.0',
  draw: 'urn:oasis:names:tc:opendocument:xmlns:drawing:1.0',
  presentation: 'urn:oasis:names:tc:opendocument:xmlns:presentation:1.0',
  text: 'urn:oasis:names:tc:opendocument:xmlns:text:1.0',
  table: 'urn:oasis:names:tc:opendocument:xmlns:table:1.0',
  svg: 'urn:oasis:names:tc:opendocument:xmlns:svg-compatible:1.0',
  fo: 'urn:oasis:names:tc:opendocument:xmlns:xsl-fo-compatible:1.0',
  style: 'urn:oasis:names:tc:opendocument:xmlns:style:1.0',
  xlink: 'http://www.w3.org/1999/xlink',
  anim: 'urn:oasis:names:tc:opendocument:xmlns:animation:1.0',
  dc: 'http://purl.org/dc/elements/1.1/',
  meta: 'urn:oasis:names:tc:opendocument:xmlns:meta:1.0',
  manifest: 'urn:oasis:names:tc:opendocument:xmlns:manifest:1.0',
}
const namespaces = Object.entries(ODF)
  .map(([prefix, uri]) => `xmlns:${prefix}="${uri}"`)
  .join(' ')

/** `content.xml` with the given automatic styles and pages. */
export const odpContent = (pages: string, styles = '') =>
  `<?xml version="1.0" encoding="UTF-8"?><office:document-content ${namespaces}><office:automatic-styles>${styles}</office:automatic-styles><office:body><office:presentation>${pages}</office:presentation></office:body></office:document-content>`

/** A minimal OpenDocument presentation: 28 × 15.75 cm pages (16:9). */
export async function minimalOdp(
  content: string,
  extra: Record<string, string | Uint8Array> = {},
): Promise<Uint8Array> {
  const zip = new JSZip()
  zip.file('mimetype', 'application/vnd.oasis.opendocument.presentation', { compression: 'STORE' })
  zip.file('content.xml', content)
  zip.file(
    'styles.xml',
    `<?xml version="1.0"?><office:document-styles ${namespaces}><office:automatic-styles><style:page-layout style:name="PM1"><style:page-layout-properties fo:page-width="28cm" fo:page-height="15.75cm"/></style:page-layout></office:automatic-styles><office:master-styles><style:master-page style:name="Default" style:page-layout-name="PM1"/></office:master-styles></office:document-styles>`,
  )
  zip.file(
    'meta.xml',
    `<?xml version="1.0"?><office:document-meta ${namespaces}><office:meta><dc:title>Lantern Moths</dc:title><dc:creator>Ada Fictional</dc:creator></office:meta></office:document-meta>`,
  )
  zip.file(
    'META-INF/manifest.xml',
    `<?xml version="1.0"?><manifest:manifest ${namespaces}><manifest:file-entry manifest:full-path="/" manifest:media-type="application/vnd.oasis.opendocument.presentation"/></manifest:manifest>`,
  )
  for (const [name, data] of Object.entries(extra)) zip.file(name, data)
  return zip.generateAsync({ type: 'uint8array', compression: 'DEFLATE' })
}

const EMU_PER_PERCENT_X = 121920
const EMU_PER_PERCENT_Y = 68580

/** A placeholder shape: its `p:ph`, its text, and, when given, its own place in page percent. */
function placeholderShape(
  ph: string,
  paragraphs: readonly string[],
  at?: readonly [x: number, y: number, w: number, h: number],
): string {
  const xfrm = at
    ? `<a:xfrm><a:off x="${at[0] * EMU_PER_PERCENT_X}" y="${at[1] * EMU_PER_PERCENT_Y}"/><a:ext cx="${at[2] * EMU_PER_PERCENT_X}" cy="${at[3] * EMU_PER_PERCENT_Y}"/></a:xfrm>`
    : ''
  const body = paragraphs.map((text) => `<a:p><a:r><a:t>${text}</a:t></a:r></a:p>`).join('')
  return `<p:sp><p:nvSpPr><p:cNvPr id="2" name="P"/><p:cNvSpPr/><p:nvPr><p:ph ${ph}/></p:nvPr></p:nvSpPr><p:spPr>${xfrm}</p:spPr><p:txBody><a:bodyPr/>${body}</p:txBody></p:sp>`
}

/** A slide layout part of the given kind, its placeholders placed. */
const layoutXml = (type: string, shapes: string) =>
  `<?xml version="1.0"?><p:sldLayout xmlns:p="${PML}" xmlns:a="${DML}" type="${type}"><p:cSld><p:spTree>${shapes}</p:spTree></p:cSld></p:sldLayout>`

/**
 * A fictional deck whose slides take their placeholders' places from slide layouts: a title
 * slide, two columns, a title and picture, and two body placeholders no layout places.
 */
export async function plannedPptx(): Promise<Uint8Array> {
  const title = placeholderShape('type="title"', [''], [5, 5, 90, 15])
  const layouts: Record<string, string> = {
    'ppt/slideLayouts/slideLayout1.xml': layoutXml(
      'title',
      placeholderShape('type="ctrTitle"', [''], [10, 30, 80, 20]) +
        placeholderShape('type="subTitle" idx="1"', [''], [10, 55, 80, 25]),
    ),
    'ppt/slideLayouts/slideLayout2.xml': layoutXml(
      'twoObj',
      title +
        placeholderShape('sz="half" idx="1"', [''], [5, 25, 43, 65]) +
        placeholderShape('sz="half" idx="2"', [''], [52, 25, 43, 65]),
    ),
    'ppt/slideLayouts/slideLayout3.xml': layoutXml(
      'picTx',
      title + placeholderShape('type="pic" idx="1"', [''], [5, 25, 90, 65]),
    ),
  }
  const layoutRels = Object.fromEntries(
    Object.keys(layouts).map((part) => [
      part.replace('slideLayouts/', 'slideLayouts/_rels/').concat('.rels'),
      rels([['rId1', 'slideMaster', '../slideMasters/slideMaster1.xml']]),
    ]),
  )
  const master = `<?xml version="1.0"?><p:sldMaster xmlns:p="${PML}" xmlns:a="${DML}"><p:cSld><p:spTree>${title}${placeholderShape('type="body" idx="1"', [''], [5, 25, 90, 65])}</p:spTree></p:cSld></p:sldMaster>`
  const toLayout = (n: number): [string, string, string] => [
    'rIdL',
    'slideLayout',
    `../slideLayouts/slideLayout${n}.xml`,
  ]
  const picture = `<p:pic><p:nvPicPr><p:cNvPr id="5" name="Reef" descr="A fictional reef"/><p:cNvPicPr/><p:nvPr><p:ph type="pic" idx="1"/></p:nvPr></p:nvPicPr><p:blipFill><a:blip r:embed="rIdP"/></p:blipFill><p:spPr/></p:pic>`
  return minimalPptx(
    [
      {
        xml: slideXml(
          placeholderShape('type="ctrTitle"', ['Lantern Moths of Orrin Fen']) +
            placeholderShape('type="subTitle" idx="1"', [
              'A fictional field season',
              'Ada Fictional',
              '2031-03-03',
            ]),
        ),
        rels: [toLayout(1)],
      },
      {
        xml: slideXml(
          placeholderShape('type="title"', ['Two Shores']) +
            placeholderShape('sz="half" idx="1"', ['Kelp', 'Mussels']) +
            placeholderShape('sz="half" idx="2"', ['Coral', 'Wrasse']),
        ),
        rels: [toLayout(2)],
      },
      {
        xml: slideXml(placeholderShape('type="title"', ['The Reef']) + picture),
        rels: [toLayout(3), ['rIdP', 'image', '../media/reef.png']],
      },
      {
        xml: slideXml(
          placeholderShape('idx="1"', ['Somewhere']) + placeholderShape('idx="2"', ['Elsewhere']),
        ),
      },
    ],
    {
      ...layouts,
      ...layoutRels,
      'ppt/slideMasters/slideMaster1.xml': master,
      'ppt/media/reef.png': PNG,
      'docProps/core.xml': `<?xml version="1.0"?><cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>Orrin Fen</dc:title><dc:creator>Ada Fictional</dc:creator></cp:coreProperties>`,
    },
  )
}
