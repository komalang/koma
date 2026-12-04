import { readFileSync } from 'node:fs'
import { brotliDecompressSync } from 'node:zlib'

interface BaseFont {
  unitsPerEm: number
  'OS/2': { capHeight: number }
  BASE?: {
    horizAxis?: {
      baseTagList: string[]
      baseScriptList: { script: { baseValues: { baseCoords: { coordinate: number }[] } } }[]
    }
  }
}

/** The WOFF2 known-table indices of the tables read here (WOFF2 §5.1). */
const READ_TABLES = new Map([
  [1, 'head'],
  [6, 'OS/2'],
  [25, 'BASE'],
])

/**
 * The `head`, `OS/2` and `BASE` tables of a WOFF2 file as a bare OpenType file. The table data
 * is unpacked with Node's own Brotli: the face reader's JavaScript Brotli takes seconds on each
 * of these large CJK faces, which is what made this test slow on a busy machine.
 */
function sfntOf(woff2: Buffer): Buffer {
  if (woff2.toString('latin1', 0, 4) !== 'wOF2') throw Error('not a WOFF2 file')
  const count = woff2.readUInt16BE(12)
  let at = 48
  const base128 = () => {
    let value = 0
    for (let i = 0; i < 5; i++) {
      const byte = woff2[at++] ?? 0
      value = value * 128 + (byte & 0x7f)
      if (!(byte & 0x80)) return value
    }
    throw Error('bad UIntBase128')
  }
  const entries: { tag: string | undefined; offset: number; length: number }[] = []
  let offset = 0
  for (let i = 0; i < count; i++) {
    const flags = woff2[at++] ?? 0
    const known = flags & 0x3f
    if (known === 63) at += 4
    const length = base128()
    const version = flags >> 6
    const transformed = known === 10 || known === 11 ? version !== 3 : version !== 0
    const stored = transformed ? base128() : length
    entries.push({ tag: READ_TABLES.get(known), offset, length })
    offset += stored
  }
  const data = brotliDecompressSync(woff2.subarray(at, at + woff2.readUInt32BE(20)))
  const tables = entries
    .flatMap(({ tag, offset, length }) =>
      tag ? [{ tag, bytes: data.subarray(offset, offset + length) }] : [],
    )
    .sort((a, b) => (a.tag < b.tag ? -1 : 1))
  const header = Buffer.alloc(12 + 16 * tables.length)
  woff2.copy(header, 0, 4, 8)
  header.writeUInt16BE(tables.length, 4)
  const parts: Buffer[] = [header]
  let place = header.length
  tables.forEach(({ tag, bytes }, i) => {
    header.write(tag, 12 + 16 * i, 'latin1')
    header.writeUInt32BE(place, 12 + 16 * i + 8)
    header.writeUInt32BE(bytes.length, 12 + 16 * i + 12)
    const padded = Buffer.alloc(Math.ceil(bytes.length / 4) * 4)
    bytes.copy(padded)
    parts.push(padded)
    place += padded.length
  })
  return Buffer.concat(parts)
}

/** A bundled face's cap height and ideographic em box, read from its own tables. */
/** A bundled face's cap height and ideographic box, read from its WOFF2 file (RND-016). */
export async function readMetrics(file: string) {
  // The face reader has no types of its own; only the tables read here are described.
  const reader = 'fontkit'
  const { create } = (await import(reader)) as { create: (data: Buffer) => BaseFont }
  const font = create(sfntOf(readFileSync(file)))
  const em = font.unitsPerEm
  const axis = font.BASE?.horizAxis
  const ideo = axis?.baseTagList.indexOf('ideo') ?? -1
  const bottom = axis?.baseScriptList[0]?.script.baseValues.baseCoords[ideo]?.coordinate
  if (bottom === undefined) throw Error(`${file} has no ideographic baseline`)
  return {
    cap: font['OS/2'].capHeight / em,
    ideoTop: (bottom + em) / em,
    ideoBottom: bottom / em,
  }
}
