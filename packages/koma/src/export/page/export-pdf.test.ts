// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest'
import { buildDeck } from '../../core/model/deck'
import { MAX_ASSET_BYTES } from '../../io/public/document-assets'
import { exportPdfImages, inlinedPdfReader, withPictures } from './export-pdf'

const pdf = vi.hoisted(() => ({ page: vi.fn(), close: vi.fn(), open: vi.fn() }))
vi.mock('../../io/public/pdf/pdf', () => ({ openPdf: pdf.open }))
afterEach(() => {
  vi.unstubAllGlobals()
  vi.resetAllMocks()
})
const deck = (refs: string[]) =>
  buildDeck(
    `[title: Fictional]\n${refs.map((ref) => `[figure src=${ref}: Caption]`).join('\n')}\n`,
    undefined,
    {},
  )
const base = () => `${location.origin}/.koma-doc/`

it('AST-005 CLI-007: converts selected pages once per original and always closes the converter', async () => {
  const read = vi.fn().mockResolvedValue(new Uint8Array([1]))
  pdf.open.mockResolvedValue(pdf)
  pdf.page.mockImplementation(async (number) => {
    if (number === 99) throw Error('PDF page is out of range')
    return { svg: `<svg id="page-${number}"/>`, width: 20, height: 10 }
  })
  const result = await exportPdfImages(
    deck(['assets/a.pdf', './assets/a.pdf#page=2', 'assets/a.pdf#page=2', 'assets/a.pdf#page=99']),
    base(),
    read,
  )
  expect(read).toHaveBeenCalledTimes(1)
  expect(pdf.page.mock.calls).toEqual([[1], [2], [99]])
  expect(pdf.close).toHaveBeenCalledTimes(1)
  expect(result.images?.vectors?.size).toBe(2)
  expect(result.problems).toEqual([
    { page: 1, detail: 'assets/a.pdf#page=99: PDF page is out of range' },
  ])
})
it.each([
  'https://example.invalid/a.pdf',
  '../a.pdf',
  'assets/../a.pdf',
  'assets/%2e%2e/a.pdf',
  '/a.pdf',
  'a.pdf#page=0',
])('AST-005: refuses unsafe reference %s before reading', async (reference) => {
  const read = vi.fn()
  const result = await exportPdfImages(deck([reference]), base(), read)
  expect(result.problems).toHaveLength(1)
  expect(read).not.toHaveBeenCalled()
  expect(pdf.open).not.toHaveBeenCalled()
})
it.each(['https://example.invalid/.koma-doc/', '/.koma-doc/', 'https://localhost/other/'])(
  'CLI-007: refuses an unscoped base %s without network access',
  async (base) => {
    const fetch = vi.fn()
    vi.stubGlobal('fetch', fetch)
    const result = await exportPdfImages(deck(['assets/a.pdf']), base)
    expect(result.problems).toHaveLength(1)
    expect(fetch).not.toHaveBeenCalled()
  },
)
it('CLI-007: scoped reads omit credentials and reject redirects and oversized originals', async () => {
  const fetch = vi.fn().mockResolvedValue(new Response(new Uint8Array([1])))
  vi.stubGlobal('fetch', fetch)
  pdf.open.mockResolvedValue(pdf)
  pdf.page.mockResolvedValue({ svg: '<svg/>', width: 20, height: 10 })
  expect((await exportPdfImages(deck(['assets/a.pdf']), base())).problems).toEqual([])
  expect(fetch.mock.calls[0]?.[1]).toEqual({ credentials: 'omit', redirect: 'error' })
  fetch.mockResolvedValue(
    new Response(null, { headers: { 'Content-Length': String(MAX_ASSET_BYTES + 1) } }),
  )
  expect((await exportPdfImages(deck(['assets/a.pdf']), base())).problems[0]?.detail).toContain(
    'size limit',
  )
  fetch.mockRejectedValue(Error('Redirect refused'))
  expect((await exportPdfImages(deck(['assets/a.pdf']), base())).problems[0]?.detail).toContain(
    'Redirect refused',
  )
})

it('AST-005: repeated references do not consume the distinct-page budget', async () => {
  pdf.open.mockResolvedValue(pdf)
  pdf.page.mockResolvedValue({ svg: '<svg/>', width: 20, height: 10 })
  const read = vi.fn().mockResolvedValue(new Uint8Array([1]))
  const result = await exportPdfImages(
    deck(Array.from({ length: 250 }, () => 'assets/a.pdf')),
    base(),
    read,
  )
  expect(result.problems).toEqual([])
  expect(pdf.page).toHaveBeenCalledTimes(1)
  expect(read).toHaveBeenCalledTimes(1)
})

it('NAT-002: PDF figures handed over as data URLs are read without fetching anything', async () => {
  const fetch = vi.fn()
  vi.stubGlobal('fetch', fetch)
  const read = inlinedPdfReader(
    new Map([
      ['assets/a.pdf', `data:application/pdf;base64,${btoa('%PDF-1.7')}`],
      ['assets/b.pdf', 'https://example.invalid/b.pdf'],
    ]),
  )
  expect(new TextDecoder().decode(await read('assets/a.pdf'))).toBe('%PDF-1.7')
  await expect(read('assets/b.pdf')).rejects.toThrow('not inlined')
  await expect(read('assets/c.pdf')).rejects.toThrow('unavailable')
  expect(fetch).not.toHaveBeenCalled()
})
it('NAT-002: handed-over pictures are drawn beside the vectors of the PDF figures', () => {
  const vectors = new Map([['a.pdf#page=1', '<svg/>']])
  const pdf = {
    images: Object.assign(new Map<string, string>(), { vectors, vectorErrors: new Map() }),
    problems: [],
  }
  const merged = withPictures(pdf, new Map([['figs/a.png', 'data:image/png;base64,AA==']]))
  expect(merged.images?.get('figs/a.png')).toBe('data:image/png;base64,AA==')
  expect(merged.images?.vectors).toBe(vectors)
  expect(withPictures(pdf, undefined)).toBe(pdf)
})
