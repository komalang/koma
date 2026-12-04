import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { JSDOM } from 'jsdom'
import { getDocument, OPS } from 'pdfjs-dist/legacy/build/pdf.mjs'
import { expect, it } from 'vitest'
import { vectorPdf } from '../../../../../../tests/fixtures/vector-pdf'
import { pdfDerivedName } from './pdf-name'
import { pageToSvg } from './pdf-vector'

const hash = (bytes: Uint8Array) => createHash('sha256').update(bytes).digest('hex')
const load = (bytes: Uint8Array) =>
  getDocument({
    data: new Uint8Array(bytes),
    disableFontFace: true,
    fontExtraProperties: true,
    useSystemFonts: false,
    standardFontDataUrl: new URL(
      '../../../../../../node_modules/pdfjs-dist/standard_fonts/',
      import.meta.url,
    ).pathname,
    stopAtErrors: true,
  })

function structure(svg: string) {
  const dom = new JSDOM(svg, { contentType: 'image/svg+xml' })
  const doc = dom.window.document
  expect(doc.querySelector('parsererror')).toBeNull()
  expect(doc.querySelector('text,image,script,foreignObject')).toBeNull()
  const paths = doc.querySelectorAll('path').length
  expect(paths).toBeGreaterThan(0)
  const clips = [...doc.querySelectorAll('clipPath')].map((clip) => clip.id)
  for (const group of doc.querySelectorAll('[clip-path]')) {
    const reference = /^url\(#([^)]+)\)$/.exec(group.getAttribute('clip-path') ?? '')
    expect(reference).not.toBeNull()
    expect(clips).toContain(reference?.[1])
  }
  const result = {
    paths,
    clips: clips.length,
    translucent: doc.querySelectorAll('path[fill-opacity="0.65"]').length,
  }
  dom.window.close()
  return result
}

it('AST-005: existing Matplotlib pages retain outlines and clipping through real Node PDF parsing', async () => {
  const bytes = new Uint8Array(await readFile('tests/fixtures/pdf/matplotlib-core.pdf'))
  const original = hash(bytes)
  expect(original).toBe('6c21043f162ac1c05b79c3854dc38add051f8a5ac69ca68318a073f3a83a9c8e')
  const task = load(bytes)
  try {
    const doc = await task.promise
    expect(doc.numPages).toBe(2)
    const first = await pageToSvg(await doc.getPage(1), OPS)
    const second = await pageToSvg(await doc.getPage(2), OPS)
    for (const vector of [first, second]) {
      expect([vector.width, vector.height]).toEqual([288, 180])
      const evidence = structure(vector.svg)
      expect(evidence.paths).toBeGreaterThan(10)
      expect(evidence.clips).toBeGreaterThan(0)
    }
    expect(first.svg).not.toBe(second.svg)
    expect(hash(bytes)).toBe(original)
  } finally {
    await task.destroy()
  }
})

it('AST-005: unsupported Multiply compositing rejects the whole page without poisoning another page', async () => {
  const normal = vectorPdf(undefined, '/ca 0.65 /CA 0.8 /BM /Normal')
  const multiply = vectorPdf(undefined, '/ca 0.65 /CA 0.8 /BM /Multiply')
  const originals = [hash(normal), hash(multiply)]
  expect(originals).toEqual([
    '96771cef9468c4213a43f5adaa0f56f74882d6e808c86db8bae767db066bfb58',
    'cb06caf71ee5d54f38f50ed4baf3316799b7534218af1180f40f6c1e4286131d',
  ])
  const normalTask = load(normal)
  const multiplyTask = load(multiply)
  try {
    const a = await normalTask.promise
    const b = await multiplyTask.promise
    const first = await pageToSvg(await a.getPage(1), OPS)
    const evidence = structure(first.svg)
    // Six letter outlines, one painted rectangle, and one clipping path.
    expect(evidence.paths).toBe(8)
    expect(evidence.clips).toBeGreaterThan(0)
    expect(evidence.translucent).toBeGreaterThan(0)
    await expect(pageToSvg(await b.getPage(1), OPS)).rejects.toThrow(
      'Unsupported PDF graphics state: BM',
    )
    const second = await pageToSvg(await b.getPage(2), OPS)
    expect(second.svg).toBe((await pageToSvg(await a.getPage(2), OPS)).svg)
    expect(second.svg).not.toBe(first.svg)
    expect((await pageToSvg(await a.getPage(1), OPS)).svg).toBe(first.svg)
    const names = await Promise.all([
      pdfDerivedName(normal, 1),
      pdfDerivedName(normal, 2),
      pdfDerivedName(multiply, 1),
    ])
    expect(new Set(names).size).toBe(3)
    expect([hash(normal), hash(multiply)]).toEqual(originals)
  } finally {
    await normalTask.destroy()
    await multiplyTask.destroy()
  }
})
