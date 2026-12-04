/**
 * A PDF imported as figure pages (IO-019): the file is carried whole as one asset, and each of
 * its pages becomes a page showing that PDF page as a picture (`assets/talk.pdf#page=3`), drawn
 * by the PDF figures KomaDocs and `koma export` already draw (AST-005, `packages/koma/src/io/public/pdf`). Reading the
 * file here needs only its page count and page size, so the import layer reads them itself from
 * the page tree, without pdf.js: the reader stays inside the import layer's boundary and loads in
 * `koma` and in the browser alike. Nothing in the PDF is run, and only its compressed object
 * streams are inflated, each and all of them under a cap (IO-020).
 */
import type { ImportInput } from '../importer'
import { ImportError, type ImportedDeck, type ImportedElement } from '../ir'

/** The most pages a PDF import makes. */
export const PDF_PAGE_LIMIT = 500
/** The most bytes the object streams of one PDF may inflate to, in all. */
const INFLATE_LIMIT = 64 * 1024 * 1024
/** The most object streams read. */
const STREAM_LIMIT = 4096
/** The largest PDF an import reads. */
const PDF_SIZE_LIMIT = 256 * 1024 * 1024
/** How far either side of `/Type /Pages` its dictionary may reach. */
const REACH = 16 * 1024
/** The most page-tree nodes read: past it, the file has more pages than an import makes. */
const NODE_LIMIT = 4 * PDF_PAGE_LIMIT

const latin1 = new TextDecoder('latin1')
/** A trailer's encryption dictionary, by reference or written in place. */
const ENCRYPT = /\/Encrypt\s+(?:\d+\s+\d+\s+R|<<)/

/** The dictionary around `at`: from its `<<` to its `>>`, nested dictionaries counted. */
function dictionaryAround(text: string, at: number): { body: string; end: number } | undefined {
  let depth = 0
  let start = -1
  for (let index = at; index >= Math.max(0, at - REACH); index--) {
    if (text.startsWith('>>', index - 1)) {
      depth++
      index--
    } else if (text.startsWith('<<', index - 1)) {
      if (depth === 0) {
        start = index - 1
        break
      }
      depth--
      index--
    }
  }
  if (start < 0) return undefined
  depth = 0
  for (let index = start; index < Math.min(text.length, start + REACH); index++) {
    if (text.startsWith('<<', index)) {
      depth++
      index++
    } else if (text.startsWith('>>', index)) {
      if (--depth === 0) return { body: text.slice(start, index + 2), end: index + 2 }
      index++
    }
  }
  return undefined
}

/** A dictionary's own entries, its nested dictionaries and arrays left out. */
function ownEntries(dictionary: string): string {
  let depth = 0
  let own = ''
  for (let index = 0; index < dictionary.length; index++) {
    if (dictionary.startsWith('<<', index)) {
      depth++
      index++
      if (depth === 1) own += '<<'
    } else if (dictionary.startsWith('>>', index)) {
      depth--
      index++
      if (depth === 0) own += '>>'
    } else if (depth === 1) own += dictionary[index]
  }
  return own
}

interface Tree {
  /** The `/Count` of the last root `/Pages` node, which an update of the file writes last. */
  root?: number
  /** The largest `/Count` of any `/Pages` node. */
  count: number
  box?: readonly number[]
  leaves: number
  /** The nodes read so far, against `NODE_LIMIT`. */
  nodes: number
}

const MEDIA_BOX = /\/MediaBox\s*\[\s*(-?[\d.]+)\s+(-?[\d.]+)\s+(-?[\d.]+)\s+(-?[\d.]+)\s*\]/

/** Each `/Type /Pages` node's `/Count` and `/MediaBox`, and the number of page leaves. */
function scan(text: string, into: Tree): void {
  for (const match of text.matchAll(/\/Type\s*\/Pages?\b/g)) {
    if (++into.nodes > NODE_LIMIT) return
    const dictionary = dictionaryAround(text, match.index ?? 0)
    if (!dictionary) continue
    const own = ownEntries(dictionary.body)
    if (!/\/Type\s*\/Pages?\b/.test(own)) continue
    const numbers = MEDIA_BOX.exec(dictionary.body)?.slice(1).map(Number)
    if (match[0].endsWith('Page')) {
      into.leaves++
      if (!into.box && numbers) into.box = numbers
      continue
    }
    const count = Number(/\/Count\s+(\d{1,9})\b/.exec(own)?.[1])
    if (!(count > 0)) continue
    into.count = Math.max(into.count, count)
    if (!/\/Parent\b/.test(own)) {
      into.root = count
      if (numbers) into.box = numbers
    }
  }
}

async function inflate(bytes: Uint8Array, budget: { left: number }): Promise<string | undefined> {
  try {
    const stream = new Blob([new Uint8Array(bytes)])
      .stream()
      .pipeThrough(new DecompressionStream('deflate'))
    const reader = stream.getReader()
    const parts: Uint8Array[] = []
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      budget.left -= value.length
      if (budget.left < 0) {
        await reader.cancel()
        throw new ImportError('unreadable', 'the PDF inflates past what an import reads')
      }
      parts.push(value)
    }
    return parts.map((part) => latin1.decode(part)).join('')
  } catch (error) {
    if (error instanceof ImportError) throw error
    return undefined
  }
}

/** The page count and the first page's size, from the page tree and its object streams. */
async function pageTree(bytes: Uint8Array, inflateLimit: number): Promise<Tree> {
  const text = latin1.decode(bytes)
  const tree: Tree = { count: 0, leaves: 0, nodes: 0 }
  scan(text, tree)
  const budget = { left: inflateLimit }
  let streams = 0
  for (const match of text.matchAll(/\/Type\s*\/ObjStm\b/g)) {
    if (++streams > STREAM_LIMIT) break
    const dictionary = dictionaryAround(text, match.index ?? 0)
    if (!dictionary || !/\/FlateDecode\b/.test(dictionary.body)) continue
    const start = /^\s*stream\r?\n/.exec(text.slice(dictionary.end, dictionary.end + 32))
    if (!start) continue
    const from = dictionary.end + start[0].length
    const length = Number(
      /\/Length\s+(\d{1,10})\b(?!\s+\d+\s+R)/.exec(ownEntries(dictionary.body))?.[1],
    )
    const end =
      Number.isSafeInteger(length) && length > 0 ? from + length : text.indexOf('endstream', from)
    if (end <= from) continue
    const inflated = await inflate(bytes.subarray(from, Math.min(end, bytes.length)), budget)
    if (inflated) scan(inflated, tree)
  }
  return tree
}

/** The file's own name for the asset, ending `.pdf`; the emitter makes it safe (IO-012). */
const assetName = (name: string) => {
  const base = name.slice(name.lastIndexOf('/') + 1).replace(/\.pdf$/i, '')
  return `${base || 'document'}.pdf`
}

/**
 * Reads a PDF as figure pages (IO-019). `inflateLimit` is the bytes its object streams may
 * inflate to in all; tests lower it to check the cap without inflating 64 MB.
 */
export async function readPdf(
  input: ImportInput,
  inflateLimit = INFLATE_LIMIT,
): Promise<ImportedDeck> {
  const head = latin1.decode(input.bytes.subarray(0, 1024))
  if (!head.includes('%PDF-'))
    throw new ImportError('unreadable', `${input.name} is not a PDF file`)
  if (input.bytes.length > PDF_SIZE_LIMIT)
    throw new ImportError(
      'unreadable',
      `${input.name} is larger than the 256 MB a PDF import reads`,
    )
  // A trailer naming an encryption dictionary refuses the file even when its page tree reads,
  // since the pages it would show cannot be drawn without the password.
  const trailer = latin1.decode(input.bytes.subarray(Math.max(0, input.bytes.length - 4096)))
  if (ENCRYPT.test(trailer))
    throw new ImportError('unreadable', `${input.name} is encrypted; import an unencrypted copy`)
  // Anything but a positive number (an options object a future caller passes) keeps the cap.
  const limit = Number.isFinite(inflateLimit) && inflateLimit > 0 ? inflateLimit : INFLATE_LIMIT
  const tree = await pageTree(input.bytes, limit)
  const pages = tree.root ?? (tree.count || tree.leaves)
  if (pages < 1)
    throw new ImportError('unreadable', `${input.name} has no pages this import can find`)
  if (pages > PDF_PAGE_LIMIT)
    throw new ImportError(
      'unreadable',
      `${input.name} has ${pages} pages, more than the ${PDF_PAGE_LIMIT} an import makes`,
    )
  const asset = 'pdf'
  const slides = Array.from({ length: pages }, (_, index) => ({
    elements: [{ kind: 'image', asset, alt: '', page: index + 1 } satisfies ImportedElement],
  }))
  const [x0 = 0, y0 = 0, x1 = 0, y1 = 0] = tree.box ?? []
  const width = Math.abs(x1 - x0)
  const height = Math.abs(y1 - y0)
  return {
    format: { id: 'pdf' },
    metadata: width > 0 && height > 0 ? { aspectRatio: { width, height } } : {},
    slides,
    assets: [
      { id: asset, name: assetName(input.name), bytes: input.bytes, mediaType: 'application/pdf' },
    ],
    // Showing each page as a picture is the mapping itself (IO-019), not a loss, so Open does not
    // count anything as left out.
    warnings: [],
  }
}
