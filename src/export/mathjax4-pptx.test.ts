import { JSDOM } from 'jsdom'
import JSZip from 'jszip'
import { expect, it } from 'vitest'
import { formulaSvg } from './formula'
import type { MeasuredSlide } from './measure'
import { buildPptx } from './pptx/pptx'

function slide(tex: string): MeasuredSlide {
  return {
    images: [],
    notes: 'Speaker note',
    frames: [
      {
        x: 100,
        y: 100,
        w: 800,
        h: 400,
        r: 0,
        paragraphs: [],
        pictures: [
          { kind: 'formula', tex, color: 'rgb(20, 30, 40)', x: 100, y: 100, w: 500, h: 200, r: 0 },
        ],
      },
    ],
  }
}

it('EXP-002: the actual PPTX builder embeds MathJax 4 path XML and unchanged TeX alt text', async () => {
  const tex = '\\mathcal{A} \\otimes \\mathbb{R}'
  const source = slide(tex),
    before = structuredClone(source)
  const blob = await buildPptx([source], { width: 1920, height: 1080 }, 'Formula fixture')
  const zip = await JSZip.loadAsync(await blob.arrayBuffer())
  const paths = Object.keys(zip.files).filter((name) => /^ppt\/media\/.*\.svg$/.test(name))
  expect(paths).toHaveLength(1)
  const path = paths[0] && zip.file(paths[0])
  if (!path) throw new Error('Missing formula SVG')
  const xml = await path.async('string')
  const doc = new JSDOM(xml, { contentType: 'image/svg+xml' }).window.document
  expect(doc.querySelector('path')).not.toBeNull()
  expect(doc.querySelector('use,image,script,foreignObject')).toBeNull()
  expect(doc.documentElement.getAttribute('aria-label')).toBe(tex)
  expect(xml).toContain('rgb(20, 30, 40)')
  const slideXml = await zip.file('ppt/slides/slide1.xml')?.async('string')
  expect(slideXml).toContain(tex)
  expect(source).toEqual(before)
})

it('EXP-002 RND-004: failure rejects the actual builder and preserves the input snapshot', async () => {
  const source = slide('日本'),
    before = structuredClone(source)
  await expect(buildPptx([source], { width: 1920, height: 1080 })).rejects.toThrow('glyph')
  expect(source).toEqual(before)
  await expect(formulaSvg('x', { display: true, color: '"><script>bad</script>' })).rejects.toThrow(
    'color',
  )
})

it('EXP-002 RND-004: invalid TeX cannot become a successful PPTX containing only an error picture', async () => {
  const source = slide('\\frac{1}{'),
    before = structuredClone(source)
  await expect(buildPptx([source], { width: 1920, height: 1080 })).rejects.toThrow()
  expect(source).toEqual(before)
})
