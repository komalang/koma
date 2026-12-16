import { text, walk } from '../../core/lang/tree'
import type { Document } from '../../core/model/deck'
import { pdfPage } from '../../core/model/resources/pdf'
import {
  assetPath,
  MAX_ASSET_BYTES,
  MAX_DOCUMENT_ASSETS,
  MAX_DOCUMENT_BYTES,
} from '../../io/public/document-assets'
import type { VectorImages } from '../../render/context'

export interface PdfExport {
  images: VectorImages | undefined
  problems: { page: number; detail: string }[]
}

/** Only the CLI's same-origin, scoped document mount supplies original PDF bytes. */
async function readPdf(path: string, base: string): Promise<Uint8Array> {
  assetPath(path)
  const root = new URL(base)
  if (
    root.origin !== location.origin ||
    root.pathname !== '/.koma-doc/' ||
    root.search ||
    root.hash ||
    root.username ||
    root.password
  )
    throw Error('PDF resource base is not the local document mount')
  const url = new URL(path.split('/').map(encodeURIComponent).join('/'), root)
  const response = await fetch(url, { credentials: 'omit', redirect: 'error' })
  if (!response.ok) throw Error('PDF resource is unavailable')
  if (Number(response.headers.get('Content-Length')) > MAX_ASSET_BYTES)
    throw Error('PDF resource exceeds the size limit')
  const bytes = new Uint8Array(await response.arrayBuffer())
  if (bytes.length > MAX_ASSET_BYTES) throw Error('PDF resource exceeds the size limit')
  return bytes
}

/** The bytes of a `data:` URL; any other URL is refused, so nothing is fetched. */
function dataUrlBytes(url: string): Uint8Array {
  const match = /^data:[^,;]*(;[^,]*)?,/u.exec(url)
  if (!match) throw Error('PDF resource is not inlined')
  const body = url.slice(match[0].length)
  if (!match[1]?.split(';').includes('base64'))
    return new TextEncoder().encode(decodeURIComponent(body))
  const text = atob(body)
  const bytes = new Uint8Array(text.length)
  for (let i = 0; i < text.length; i++) bytes[i] = text.charCodeAt(i)
  return bytes
}

/**
 * A reader of the PDF files among `pictures` (path to `data:` URL), for a page that is handed the
 * deck's pictures instead of having its folder served (NAT-002). A path not among them, or not
 * inlined, is unavailable.
 */
export function inlinedPdfReader(pictures: ReadonlyMap<string, string>) {
  return async (path: string): Promise<Uint8Array> => {
    const url = pictures.get(assetPath(path))
    if (url === undefined) throw Error('PDF resource is unavailable')
    if (url.length > (MAX_ASSET_BYTES * 4) / 3 + 1024)
      throw Error('PDF resource exceeds the size limit')
    const bytes = dataUrlBytes(url)
    if (bytes.length > MAX_ASSET_BYTES) throw Error('PDF resource exceeds the size limit')
    return bytes
  }
}

/**
 * The pictures to draw with: `pictures` handed to the page, by path, beside the vectors of its PDF
 * figures. Without `pictures`, the PDF figures' own map, and the rest are found under `base`.
 */
export function withPictures(
  pdf: PdfExport,
  pictures: ReadonlyMap<string, string> | undefined,
): PdfExport {
  if (!pictures) return pdf
  const images = Object.assign(new Map(pictures), {
    vectors: pdf.images?.vectors ?? new Map<string, string>(),
    vectorErrors: pdf.images?.vectorErrors ?? new Map<string, string>(),
  })
  return { images, problems: pdf.problems }
}

/** Reuse the editor converter; never read a packaged SVG derivative as trusted drawing. */
export async function exportPdfImages(
  deck: Document,
  base: string,
  read: (path: string, base: string) => Promise<Uint8Array> = readPdf,
): Promise<PdfExport> {
  const references: { page: number; source: string; path: string; selected: number }[] = []
  const problems: PdfExport['problems'] = []
  const selectedPages = new Set<string>()
  for (const [index, slide] of deck.slides.entries())
    walk(slide.content.root, (node) => {
      const source = node.head === 'img' ? text(node, 'src') : undefined
      if (!source || !/\.pdf(?:#|$)/i.test(source)) return
      try {
        const selected = pdfPage(source)
        if (!selected) throw Error('Invalid PDF page reference')
        // Only an optional leading ./ is normalized; do not reinterpret traversal or URL aliases.
        const path = assetPath(selected.path.replace(/^(?:\.\/)+/, ''))
        const key = `${path}#page=${selected.page}`
        if (!selectedPages.has(key) && selectedPages.size >= MAX_DOCUMENT_ASSETS)
          throw Error('Too many distinct PDF pages')
        selectedPages.add(key)
        references.push({ page: index + 1, source, path, selected: selected.page })
      } catch (error) {
        problems.push({ page: index + 1, detail: `${source}: ${String(error)}` })
      }
    })
  if (!references.length) return { images: undefined, problems }
  const vectors = new Map<string, string>(),
    vectorErrors = new Map<string, string>()
  const images = Object.assign(new Map<string, string>(), { vectors, vectorErrors })
  const byPath = new Map<string, typeof references>()
  for (const ref of references) {
    const uses = byPath.get(ref.path)
    if (uses) uses.push(ref)
    else byPath.set(ref.path, [ref])
  }
  let total = 0
  for (const [path, uses] of byPath) {
    const failed = new Map<number, string>()
    try {
      const bytes = new Uint8Array(await read(path, base))
      total += bytes.length
      if (bytes.length > MAX_ASSET_BYTES || total > MAX_DOCUMENT_BYTES)
        throw Error('PDF resources exceed the size limit')
      const { openPdf } = await import('../../io/public/pdf/pdf')
      const pdf = await openPdf(bytes)
      try {
        for (const number of new Set(uses.map((ref) => ref.selected))) {
          try {
            const vector = await pdf.page(number)
            const size = new TextEncoder().encode(vector.svg).length
            total += size
            if (size > MAX_ASSET_BYTES || total > MAX_DOCUMENT_BYTES)
              throw Error('PDF vectors exceed the size limit')
            vectors.set(`${path}#page=${number}`, vector.svg)
          } catch (error) {
            failed.set(number, error instanceof Error ? error.message : String(error))
          }
        }
      } finally {
        await pdf.close()
      }
    } catch (error) {
      for (const ref of uses)
        failed.set(ref.selected, error instanceof Error ? error.message : String(error))
    }
    for (const ref of uses) {
      const error = failed.get(ref.selected)
      if (error) {
        vectorErrors.set(`${path}#page=${ref.selected}`, error)
        problems.push({ page: ref.page, detail: `${ref.source}: ${error}` })
      }
    }
  }
  return { images, problems }
}
