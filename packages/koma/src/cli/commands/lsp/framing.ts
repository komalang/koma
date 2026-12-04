/**
 * The Language Server base protocol (CLI-018): each message is a header of `Name: value` lines
 * ending in an empty line, then a UTF-8 JSON body exactly `Content-Length` bytes long.
 */

const encoder = new TextEncoder()
const decoder = new TextDecoder('utf-8')

/** A header longer than this without its empty line is not one. */
const HEADER_LIMIT = 8 * 1024
/** The largest body read: a document's text, with room for the JSON around it. */
const BODY_LIMIT = 256 * 1024 * 1024

/** One message, framed for the client. */
export function frame(message: unknown): string {
  const body = JSON.stringify(message)
  return `Content-Length: ${encoder.encode(body).length}\r\n\r\n${body}`
}

/** What a stream held: a message body, or why a header was dropped. */
export type Framed = { body: string } | { problem: string }

const headerEnd = (bytes: Uint8Array) => {
  for (let at = 0; at + 3 < bytes.length; at++)
    if (bytes[at] === 13 && bytes[at + 1] === 10 && bytes[at + 2] === 13 && bytes[at + 3] === 10)
      return at
  return -1
}

/** The Content-Length a header gives, if it gives one. */
function contentLength(header: string): number | undefined {
  let length: number | undefined
  for (const line of header.split('\r\n')) {
    const match = /^content-length:\s*(\d+)\s*$/i.exec(line)
    if (match) length = Number(match[1])
  }
  return length
}

/** A body being read, or how many bytes of a refused one are still to pass. */
type Pending = { bytes: Uint8Array; filled: number } | { skip: number }

/** Reads framed messages from a byte stream however it is cut into chunks. */
export function frameReader() {
  /** Bytes of a header not yet ended. */
  let header = new Uint8Array(0)
  let body: Pending | undefined
  /** Takes what the pending body needs from `rest`; returns what is left. */
  const fill = (pending: Pending, rest: Uint8Array, out: Framed[]) => {
    if ('skip' in pending) {
      const taken = Math.min(pending.skip, rest.length)
      body = pending.skip === taken ? undefined : { skip: pending.skip - taken }
      return rest.subarray(taken)
    }
    const taken = Math.min(pending.bytes.length - pending.filled, rest.length)
    pending.bytes.set(rest.subarray(0, taken), pending.filled)
    pending.filled += taken
    if (pending.filled === pending.bytes.length) {
      out.push({ body: decoder.decode(pending.bytes) })
      body = undefined
    }
    return rest.subarray(taken)
  }
  /** Reads a header from `rest`, after what came before it; returns what is left. */
  const begin = (rest: Uint8Array, out: Framed[]) => {
    const joined = new Uint8Array(header.length + rest.length)
    joined.set(header)
    joined.set(rest, header.length)
    const end = headerEnd(joined)
    header = end < 0 && joined.length <= HEADER_LIMIT ? joined : new Uint8Array(0)
    if (end < 0) {
      if (joined.length > HEADER_LIMIT)
        out.push({ problem: 'a header without its end was dropped' })
      return new Uint8Array(0)
    }
    const length = contentLength(decoder.decode(joined.subarray(0, end)))
    if (length === undefined) out.push({ problem: 'a header without Content-Length was dropped' })
    else if (length > BODY_LIMIT) {
      out.push({ problem: 'a message over the size limit was dropped' })
      body = { skip: length }
    } else if (length === 0) out.push({ body: '' })
    else body = { bytes: new Uint8Array(length), filled: 0 }
    return joined.subarray(end + 4)
  }
  return function push(chunk: Uint8Array): Framed[] {
    const out: Framed[] = []
    let rest = chunk
    while (rest.length > 0) rest = body ? fill(body, rest, out) : begin(rest, out)
    return out
  }
}
