import { inflateSync } from 'node:zlib'
import { JSDOM } from 'jsdom'
import { getDocument, OPS } from 'pdfjs-dist/legacy/build/pdf.mjs'
import { expect, it } from 'vitest'
import { figurePdf } from '../../../../../../tests/fixtures/figure-pdf'
import { PDF_FIGURE_FIX, PdfFigureError, undrawn, withFix } from './pdf-fix'
import { pngBytes, rgbaPixels } from './pdf-image'
import { pageToSvg } from './pdf-vector'

const load = (bytes: Uint8Array) =>
  getDocument({
    data: new Uint8Array(bytes),
    disableFontFace: true,
    fontExtraProperties: true,
    useSystemFonts: false,
    isOffscreenCanvasSupported: false,
    isImageDecoderSupported: false,
    standardFontDataUrl: new URL(
      '../../../../../../node_modules/pdfjs-dist/standard_fonts/',
      import.meta.url,
    ).pathname,
    stopAtErrors: true,
  })

const svgDocument = (svg: string) => {
  const dom = new JSDOM(svg, { contentType: 'image/svg+xml' })
  expect(dom.window.document.querySelector('parsererror')).toBeNull()
  return dom.window.document
}

/** The pixels of a PNG this module wrote: 8-bit RGBA rows with no filter. */
function decodePng(bytes: Uint8Array) {
  const view = new DataView(bytes.buffer, bytes.byteOffset)
  const width = view.getUint32(16)
  const height = view.getUint32(20)
  const chunks: Uint8Array[] = []
  for (let at = 8; at < bytes.length; ) {
    const length = view.getUint32(at)
    const type = new TextDecoder().decode(bytes.subarray(at + 4, at + 8))
    if (type === 'IDAT') chunks.push(bytes.subarray(at + 8, at + 8 + length))
    at += 12 + length
  }
  const raw = inflateSync(Buffer.concat(chunks))
  const rows = [...Array(height).keys()].map((y) =>
    [...raw.subarray(y * (width * 4 + 1) + 1, (y + 1) * (width * 4 + 1))].join(','),
  )
  return { width, height, rows }
}

it('AST-005: a transparency group draws its content once, at the opacity it was drawn with', async () => {
  const task = load(figurePdf())
  try {
    const doc = await task.promise
    const vector = await pageToSvg(await doc.getPage(1), OPS)
    const svg = svgDocument(vector.svg)
    const group = svg.querySelector('g[opacity="0.5"]')
    expect(group).not.toBeNull()
    const paths = group?.querySelectorAll('path[fill="#1a4ccc"]') ?? []
    expect(paths).toHaveLength(1)
    // Inside the group its own colours are opaque; the group as a whole is half opaque.
    expect(paths[0]?.getAttribute('fill-opacity')).toBe('1')
    expect(svg.querySelectorAll('path[fill="#1a4ccc"]')).toHaveLength(1)
  } finally {
    await task.destroy()
  }
})

it('AST-005: a picture the PDF carries is drawn in its place, its first row at the top', async () => {
  const task = load(figurePdf())
  try {
    const doc = await task.promise
    const vector = await pageToSvg(await doc.getPage(2), OPS)
    const svg = svgDocument(vector.svg)
    expect(svg.querySelectorAll('path[stroke="#000000"]')).toHaveLength(1)
    const images = svg.querySelectorAll('image')
    expect(images).toHaveLength(1)
    const image = images[0]
    const href = image?.getAttribute('href') ?? ''
    expect(href.startsWith('data:image/png;base64,')).toBe(true)
    const png = decodePng(new Uint8Array(Buffer.from(href.split(',')[1] ?? '', 'base64')))
    expect([png.width, png.height]).toEqual([2, 2])
    expect(png.rows).toEqual(['255,0,0,255,0,255,0,255', '0,0,255,255,255,255,255,255'])
    // 60 × 40 points at (20, 30) in a 100-point page, PDF y up: top-left (20, 30) in SVG.
    expect(image?.getAttribute('transform')).toBe('matrix(60 0 0 40 20 30)')
  } finally {
    await task.destroy()
  }
})

it('AST-005: a knockout group still fails the whole page, and the report says what to do', async () => {
  const task = load(figurePdf())
  try {
    const doc = await task.promise
    const failure = await pageToSvg(await doc.getPage(3), OPS).catch((error: unknown) => error)
    expect(failure).toBeInstanceOf(PdfFigureError)
    expect(failure).toMatchObject({ code: 'TransparencyGroup' })
    expect(String(failure)).toContain('Unsupported PDF transparency group')
    const reported = withFix(failure)
    expect(String(reported)).toContain('Unsupported PDF transparency group')
    expect(String(reported)).toContain(PDF_FIGURE_FIX)
    expect(PDF_FIGURE_FIX).toContain('save the figure as SVG, or as PNG')
  } finally {
    await task.destroy()
  }
})

it('AST-005: only drawing the converter does not cover gets the fix; a broken file keeps its message', () => {
  for (const [error, message] of [
    [
      undrawn('Operation', { operation: 'paintImageMaskXObject' }),
      'Unsupported PDF drawing operation: paintImageMaskXObject',
    ],
    [undrawn('GraphicsState', { key: 'BM' }), 'Unsupported PDF graphics state: BM'],
    [undrawn('Glyph'), 'PDF glyph is unavailable'],
    [undrawn('Type3Glyph'), 'PDF Type3 glyph is unavailable'],
  ] as const) {
    expect(error.message).toBe(message)
    const reported = withFix(error)
    expect(String(reported)).toBe(`Error: ${message}. ${PDF_FIGURE_FIX}`)
    // Said once, however many times the failure passes through.
    expect(withFix(reported)).toBe(reported)
    expect(reported).toMatchObject({ code: error.code, values: error.values, fixed: true })
  }
  for (const message of [
    'Invalid PDF structure',
    'PDF page is out of range',
    'Unsupported PDF binary resource',
  ])
    expect(String(withFix(new Error(message)))).toBe(`Error: ${message}`)
})

it('AST-005: picture data of each kind PDF.js gives becomes the same RGBA pixels', async () => {
  expect([...rgbaPixels({ width: 2, height: 1, kind: 2, data: [1, 2, 3, 4, 5, 6] })]).toEqual([
    1, 2, 3, 255, 4, 5, 6, 255,
  ])
  expect([...rgbaPixels({ width: 1, height: 1, kind: 3, data: [9, 8, 7, 6] })]).toEqual([
    9, 8, 7, 6,
  ])
  // One bit a pixel, rows padded to a byte, 1 for white.
  expect([...rgbaPixels({ width: 3, height: 2, kind: 1, data: [0b10100000, 0b01000000] })]).toEqual(
    [
      255, 255, 255, 255, 0, 0, 0, 255, 255, 255, 255, 255, 0, 0, 0, 255, 255, 255, 255, 255, 0, 0,
      0, 255,
    ],
  )
  expect(() => rgbaPixels({ width: 1, height: 1, kind: 9, data: [0] })).toThrow(
    'Unsupported PDF image kind',
  )
  expect(() => rgbaPixels({ width: 2, height: 2, kind: 2, data: [0, 0, 0] })).toThrow(
    'PDF image data is incomplete',
  )
  expect(() => rgbaPixels({ width: 0, height: 2, kind: 2, data: [] })).toThrow(
    'PDF image size is unsupported',
  )
  const png = decodePng(await pngBytes(1, 2, new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8])))
  expect(png.rows).toEqual(['1,2,3,4', '5,6,7,8'])
})
