import { readFileSync } from 'node:fs'
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs'
import { describe, expect, it } from 'vitest'
import { figurePdf } from '../../../../../tests/fixtures/figure-pdf'
import { vectorPdf } from '../../../../../tests/fixtures/vector-pdf'
import { readText } from '../../core/lang/text'
import { emitKoma } from '../emit'
import { bundledImporters } from '../registry'
import { PDF_PAGE_LIMIT, readPdf } from './pdf'

const latin1 = (text: string) => Uint8Array.from(text, (char) => char.charCodeAt(0))

async function deflate(text: string): Promise<Uint8Array> {
  const stream = new Blob([latin1(text)]).stream().pipeThrough(new CompressionStream('deflate'))
  return new Uint8Array(await new Response(stream).arrayBuffer())
}

/** A fictional PDF of `pages` pages whose page tree is written plainly. */
function plainPdf(pages: number, box = '0 0 960 540'): Uint8Array {
  const kids = Array.from({ length: pages }, (_, index) => `${index + 3} 0 R`).join(' ')
  const leaves = Array.from(
    { length: pages },
    (_, index) => `${index + 3} 0 obj\n<< /Type /Page /Parent 2 0 R /Resources << >> >>\nendobj\n`,
  ).join('')
  return latin1(
    `%PDF-1.4\n1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n2 0 obj\n<< /Type /Pages /Kids [${kids}] /Count ${pages} /MediaBox [${box}] >>\nendobj\n${leaves}trailer\n<< /Root 1 0 R >>\n%%EOF\n`,
  )
}

/** A fictional PDF whose page tree sits in a compressed object stream, as newer writers do. */
async function streamedPdf(pages: number): Promise<Uint8Array> {
  const objects = `<< /Type /Pages /Kids [] /Count ${pages} /MediaBox [0 0 720 540] >> << /Type /Page /Parent 2 0 R >>`
  const body = await deflate(`2 0 3 70 ${objects}`)
  const head = latin1(
    `%PDF-1.7\n1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n5 0 obj\n<< /Type /ObjStm /N 2 /First 9 /Filter /FlateDecode /Length ${body.length} >>\nstream\n`,
  )
  const tail = latin1('\nendstream\nendobj\n%%EOF\n')
  return new Uint8Array([...head, ...body, ...tail])
}

const pdfjsPages = async (bytes: Uint8Array) =>
  (await getDocument({ data: new Uint8Array(bytes), useSystemFonts: false }).promise).numPages

describe('IO-019: PDF as figure pages', () => {
  it('IO-019: each page shows its PDF page from the one carried asset, the page size following the first page', async () => {
    const pdf = plainPdf(3)
    const deck = await bundledImporters().read({ name: 'slides/Talk.pdf', bytes: pdf })
    expect(deck.format.id).toBe('pdf')
    expect(deck.metadata.aspectRatio).toEqual({ width: 960, height: 540 })
    const { source, assets, warnings } = emitKoma(deck)
    expect(source).toBe(
      '===\nsize: 16:9\n===\n\n![](assets/Talk.pdf#page=1)\n\n+++\n\n![](assets/Talk.pdf#page=2)\n\n+++\n\n![](assets/Talk.pdf#page=3)\n',
    )
    expect(readText(source).findings.filter((finding) => finding.level === 'error')).toEqual([])
    expect([...assets.keys()]).toEqual(['assets/Talk.pdf'])
    expect(assets.get('assets/Talk.pdf')).toEqual(pdf)
    expect(warnings).toEqual([])
  })

  it('IO-019: the page count agrees with pdf.js on fictional PDFs, and object streams are read', async () => {
    const files = [
      plainPdf(2),
      figurePdf(),
      vectorPdf(),
      new Uint8Array(
        readFileSync(
          new URL('../../../../../tests/fixtures/pdf/matplotlib-core.pdf', import.meta.url),
        ),
      ),
    ]
    for (const bytes of files) {
      const deck = await bundledImporters().read({ name: 'figure.pdf', bytes })
      expect(deck.slides).toHaveLength(await pdfjsPages(bytes))
    }
    const streamed = await bundledImporters().read({ name: 'new.pdf', bytes: await streamedPdf(4) })
    expect(streamed.slides).toHaveLength(4)
    expect(streamed.metadata.aspectRatio).toEqual({ width: 720, height: 540 })
  })

  it('IO-019, IO-020: a file that is not a PDF, an encrypted one whatever its page count, one without pages, too many pages is refused', async () => {
    const read = (bytes: Uint8Array, name = 'talk.pdf') =>
      bundledImporters().read({ name, bytes }, { importer: 'pdf' })
    await expect(read(latin1('not a pdf'))).rejects.toMatchObject({ reason: 'unreadable' })
    await expect(read(latin1('%PDF-1.4\ntrailer << /Encrypt 3 0 R >>\n%%EOF'))).rejects.toThrow(
      /encrypted/,
    )
    // An encrypted file is refused even when its page tree reads, by reference or in place.
    for (const dictionary of ['/Encrypt 9 0 R', '/Encrypt << /Filter /Standard /V 2 >>']) {
      const pdf = new TextDecoder('latin1').decode(plainPdf(2))
      const locked = latin1(pdf.replace('<< /Root 1 0 R >>', `<< /Root 1 0 R ${dictionary} >>`))
      await expect(read(locked)).rejects.toThrow(/encrypted/)
    }
    // A name that only begins like it is not an encryption dictionary.
    const named = new TextDecoder('latin1')
      .decode(plainPdf(1))
      .replace('%%EOF', '% /Encrypted\n%%EOF')
    expect((await read(latin1(named))).slides).toHaveLength(1)
    await expect(read(latin1('%PDF-1.4\n%%EOF'))).rejects.toThrow(/no pages/)
    await expect(read(plainPdf(1).subarray(0, 0))).rejects.toMatchObject({ reason: 'unreadable' })
    const many = latin1(
      `%PDF-1.4\n2 0 obj\n<< /Type /Pages /Count ${PDF_PAGE_LIMIT + 1} >>\nendobj\n`,
    )
    await expect(read(many)).rejects.toThrow(/more than/)
    // A file of endless page nodes stops being read at the node cap.
    const endless = latin1(`%PDF-1.4\n${'<< /Type /Page >>\n'.repeat(200_000)}`)
    await expect(read(endless)).rejects.toThrow(/more than/)
  })

  it('IO-020: an object stream inflating past the cap stops the read, whatever its declared length', async () => {
    // The cap is lowered to 1 MiB so the bomb stays small; the reader's own cap is 64 MiB.
    const bomb = await deflate(' '.repeat(4 * 1024 * 1024))
    const head = latin1(
      `%PDF-1.7\n1 0 obj\n<< /Type /ObjStm /N 1 /First 4 /Filter /FlateDecode /Length ${bomb.length} >>\nstream\n`,
    )
    const file = new Uint8Array(head.length + bomb.length)
    file.set(head)
    file.set(bomb, head.length)
    await expect(readPdf({ name: 'talk.pdf', bytes: file }, 1024 * 1024)).rejects.toThrow(
      /inflates past/,
    )
    // A limit that is not a positive number falls back to the reader's own 64 MiB cap, which
    // this 4 MiB stream stays under, so the file is refused for having no pages instead.
    await expect(readPdf({ name: 'talk.pdf', bytes: file }, Number.NaN)).rejects.toThrow(/no pages/)
  })
})
