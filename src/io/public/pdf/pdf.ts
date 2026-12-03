import { GlobalWorkerOptions, getDocument, OPS } from 'pdfjs-dist'
import worker from 'pdfjs-dist/build/pdf.worker.min.mjs?url'
import { withFix } from './pdf-fix'
import { pageToSvg } from './pdf-vector'

export { pdfDerivedName } from './pdf-name'

GlobalWorkerOptions.workerSrc = worker
const fonts = import.meta.glob<string>(
  [
    '/node_modules/pdfjs-dist/{standard_fonts,cmaps,wasm}/*.{pfb,ttf,bcmap,wasm}',
    '!/node_modules/pdfjs-dist/wasm/quickjs-eval.wasm',
  ],
  {
    eager: true,
    import: 'default',
    query: '?url',
  },
)
class PdfBinaryData {
  async fetch({ kind, filename }: { kind: string; filename: string }) {
    const directory = (
      { standardFontDataUrl: 'standard_fonts', cMapUrl: 'cmaps', wasmUrl: 'wasm' } as Record<
        string,
        string
      >
    )[kind]
    if (!directory) throw new Error('Unsupported PDF binary resource')
    const url = fonts[`/node_modules/pdfjs-dist/${directory}/${filename}`]
    if (!url) throw new Error('PDF standard font is unavailable')
    // Library bundles inline this exact reviewed manifest entry; no host network is needed.
    if (url.startsWith('data:')) {
      const comma = url.indexOf(',')
      if (comma < 0 || !url.slice(0, comma).endsWith(';base64'))
        throw Error('Invalid PDF binary data')
      return Uint8Array.from(atob(url.slice(comma + 1)), (char) => char.charCodeAt(0))
    }
    const response = await fetch(url)
    if (!response.ok) throw new Error('PDF standard font could not be loaded')
    return new Uint8Array(await response.arrayBuffer())
  }
}

export async function openPdf(bytes: Uint8Array) {
  const task = getDocument({
    data: new Uint8Array(bytes),
    disableFontFace: true,
    fontExtraProperties: true,
    useSystemFonts: false,
    BinaryDataFactory: PdfBinaryData,
    useWorkerFetch: false,
    // Pictures come back as pixel data the figure's SVG can hold, not as browser bitmaps.
    isOffscreenCanvasSupported: false,
    isImageDecoderSupported: false,
    stopAtErrors: true,
  })
  try {
    const doc = await task.promise
    return {
      pages: doc.numPages,
      page: async (number: number) => {
        if (!Number.isSafeInteger(number) || number < 1 || number > doc.numPages)
          throw new Error('PDF page is out of range')
        try {
          return await pageToSvg(await doc.getPage(number), OPS)
        } catch (error) {
          throw withFix(error)
        }
      },
      close: () => task.destroy(),
    }
  } catch (error) {
    await task.destroy()
    throw error
  }
}
