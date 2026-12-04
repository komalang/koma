import type { PDFPageProxy } from 'pdfjs-dist'
import { expect, it } from 'vitest'
import { pdfPage } from '../../../core/model/resources/pdf'
import { assetType, validateAssets } from '../document-assets'
import { pageToSvg, svgPath } from './pdf-vector'

it('AST-005: selects first or explicit one-based page without changing the original path', () => {
  expect(pdfPage('figures/chart.pdf')).toEqual({ path: 'figures/chart.pdf', page: 1 })
  expect(pdfPage('figures/chart.pdf#page=2')).toEqual({ path: 'figures/chart.pdf', page: 2 })
  expect(pdfPage('chart.pdf#page=0')).toBeUndefined()
  expect(pdfPage('chart.pdf#page=9007199254740993')).toBeUndefined()
})
it('AST-005: serializes real outline commands and rejects unknown or truncated paths', () => {
  expect(svgPath([0, 1, 2, 1, 3, 4, 4])).toBe('M1 2 L3 4 Z')
  expect(() => svgPath([9])).toThrow('Unsupported PDF path')
  expect(() => svgPath([0, 1])).toThrow('Unsupported PDF path')
})
it('AST-005: unknown drawing operations fail the complete page instead of losing content', async () => {
  const page = {
    getViewport: () => ({ width: 20, height: 10, transform: [1, 0, 0, -1, 0, 10] }),
    getOperatorList: async () => ({ fnArray: [999], argsArray: [[]] }),
    commonObjs: {},
  } as unknown as PDFPageProxy
  await expect(pageToSvg(page, {})).rejects.toThrow('Unsupported PDF drawing operation')
})
it('AST-005: original PDF bytes and derived SVG use the same validated document resource path', () => {
  expect(assetType('assets/figure.pdf')).toBe('application/pdf')
  expect(() =>
    validateAssets([
      {
        path: 'assets/figure.pdf',
        bytes: new Uint8Array([37, 80, 68, 70]),
        mediaType: 'application/pdf',
      },
      {
        path: 'assets/figure-page-2.svg',
        bytes: new TextEncoder().encode('<svg/>'),
        mediaType: 'image/svg+xml',
      },
    ]),
  ).not.toThrow()
})

it('AST-005: unsupported stroked text fails explicitly instead of changing the requested stroke width', async () => {
  const font = { loadedName: 'fixture', missingFile: false, vertical: false, isType3Font: false }
  const page = {
    getViewport: () => ({ width: 20, height: 10, transform: [1, 0, 0, -1, 0, 10] }),
    getOperatorList: async () => ({
      fnArray: [38, 37, 44],
      argsArray: [[1], ['g_fixture', 20], [[{ fontChar: 'X', width: 600, isSpace: false }]]],
    }),
    commonObjs: {
      get: (_id: string, callback?: (value: unknown) => void) => {
        callback?.(font)
        return font
      },
    },
  } as unknown as PDFPageProxy
  await expect(
    pageToSvg(page, { setTextRenderingMode: 38, setFont: 37, showText: 44 }),
  ).rejects.toThrow('Unsupported PDF font or text mode')
})

it.each([true, false])(
  'AST-005: an absent space glyph advances without notdef, word spacing flag %s',
  async (isSpace) => {
    const font = { loadedName: 'fixture', missingFile: false, vertical: false, isType3Font: false }
    const glyph = { fontChar: ' ', unicode: ' ', width: 278, isSpace, isInFont: false }
    const outlines: string[] = []
    const page = {
      getViewport: () => ({ width: 20, height: 10, transform: [1, 0, 0, -1, 0, 10] }),
      getOperatorList: async () => ({
        fnArray: [1, 3, 4, 2],
        argsArray: [
          ['g_fixture', 10],
          [5],
          [2],
          [[glyph, { ...glyph, fontChar: 'X', isSpace: false, isInFont: true }]],
        ],
      }),
      commonObjs: {
        get: (id: string, callback?: (value: unknown) => void) => {
          if (callback) {
            callback(font)
            return font
          }
          outlines.push(id)
          return { path: [0, 0, 0, 1, 1, 1] }
        },
      },
    } as unknown as PDFPageProxy
    const ops = { setFont: 1, showText: 2, setWordSpacing: 3, setCharSpacing: 4 }
    const vector = await pageToSvg(page, ops)
    expect(outlines).toEqual(['fixture_path_X'])
    expect(vector.svg.match(/<path\b/g)).toHaveLength(1)
    const transform = /transform="matrix\(([^)]+)\)"/.exec(vector.svg)?.[1]?.split(' ')
    expect(Number(transform?.[4])).toBeCloseTo(isSpace ? 9.78 : 4.78)
    glyph.isSpace = false
    glyph.unicode = 'X'
    await expect(pageToSvg(page, ops)).rejects.toThrow('PDF glyph is unavailable')
  },
)
