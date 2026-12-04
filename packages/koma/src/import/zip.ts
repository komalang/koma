/**
 * Reading the ZIP archives other formats are written in (PowerPoint, OpenDocument), for any
 * importer (IO-011). Nothing is ever extracted to disk: entries are read into memory, an entry
 * whose path could leave its folder refuses the whole archive, and decompression stops at a cap
 * counted on the bytes actually produced, never on the sizes the archive declares.
 */
import { ImportError } from './ir'

export interface ZipLimits {
  /** The archive itself. */
  readonly archiveBytes: number
  readonly entries: number
  /** One entry once decompressed. */
  readonly entryBytes: number
  /** Every entry read from one archive, together, once decompressed. */
  readonly totalBytes: number
}

export const ZIP_LIMITS: ZipLimits = {
  archiveBytes: 512 * 1024 * 1024,
  entries: 10_000,
  entryBytes: 256 * 1024 * 1024,
  totalBytes: 1024 * 1024 * 1024,
}

const unsafe = (message: string) => new ImportError('unsafe-archive', message)

/** Whether the bytes start as a ZIP archive does: a local entry, or an empty archive's end. */
export function isZip(bytes: Uint8Array): boolean {
  return (
    bytes[0] === 0x50 &&
    bytes[1] === 0x4b &&
    ((bytes[2] === 0x03 && bytes[3] === 0x04) || (bytes[2] === 0x05 && bytes[3] === 0x06))
  )
}

/**
 * An entry's path, checked to stay inside the archive: relative, `/`-separated, without `.` or
 * `..` segments, a drive, a backslash or a control character. A folder entry keeps its `/`.
 */
export function safeZipPath(name: string): string {
  if (name === '' || name.startsWith('/') || /^[A-Za-z]:/.test(name))
    throw unsafe(`An archive entry has an absolute path: ${JSON.stringify(name)}`)
  // biome-ignore lint/suspicious/noControlCharactersInRegex: control characters are what it refuses.
  if (/[\\\u0000-\u001f]/.test(name))
    throw unsafe(`An archive entry has a backslash or control character: ${JSON.stringify(name)}`)
  const parts = name.replace(/\/$/, '').split('/')
  if (parts.some((part) => part === '' || part === '.' || part === '..'))
    throw unsafe(`An archive entry leaves its folder: ${JSON.stringify(name)}`)
  return name
}

interface CentralEntry {
  readonly name: string
  readonly size: number
  readonly symlink: boolean
}

/** The central directory's entries, read without decompressing; undefined when it is not one. */
function centralDirectory(bytes: Uint8Array, limits: ZipLimits): CentralEntry[] | undefined {
  if (bytes.length < 22 || bytes.length > limits.archiveBytes) return undefined
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  let end = -1
  for (let at = bytes.length - 22; at >= Math.max(0, bytes.length - 65_557); at--)
    if (v.getUint32(at, true) === 0x06054b50) {
      end = at
      break
    }
  if (end < 0) return undefined
  const count = v.getUint16(end + 10, true)
  const start = v.getUint32(end + 16, true)
  if (count > limits.entries || start > end) return undefined
  const decoder = new TextDecoder('utf-8', { fatal: false })
  const entries: CentralEntry[] = []
  let at = start
  for (let index = 0; index < count; index++) {
    if (at + 46 > end || v.getUint32(at, true) !== 0x02014b50) return undefined
    const size = v.getUint32(at + 24, true)
    const length = v.getUint16(at + 28, true)
    const next = at + 46 + length + v.getUint16(at + 30, true) + v.getUint16(at + 32, true)
    if (next > end) return undefined
    const mode = v.getUint32(at + 38, true) >>> 16
    entries.push({
      name: decoder.decode(bytes.subarray(at + 46, at + 46 + length)),
      size,
      symlink: (mode & 0xf000) === 0xa000,
    })
    at = next
  }
  return entries
}

/**
 * The names an archive lists, for telling formats apart (IO-010): read from its directory without
 * decompressing anything. Undefined when the bytes are not a readable ZIP archive.
 */
export function zipEntryNames(
  bytes: Uint8Array,
  limits: ZipLimits = ZIP_LIMITS,
): readonly string[] | undefined {
  if (!isZip(bytes)) return undefined
  return centralDirectory(bytes, limits)?.map((entry) => entry.name)
}

/** An archive opened for reading: its file paths, and each file's bytes on request. */
export interface ImportZip {
  /** File entries only, in archive order; folders are left out. */
  readonly paths: readonly string[]
  has(path: string): boolean
  read(path: string): Promise<Uint8Array>
  /** The entry decoded as UTF-8; a BOM is dropped. */
  readText(path: string): Promise<string>
}

interface ByteStream {
  on(event: 'data', callback: (chunk: Uint8Array) => void): ByteStream
  on(event: 'error', callback: (error: Error) => void): ByteStream
  on(event: 'end', callback: () => void): ByteStream
  pause(): void
  resume(): void
}

/**
 * Opens an archive with every path checked first (IO-011). Each read is capped on its own and
 * against what the archive has already produced. JSZip loads only here, when an archive is read.
 */
export async function openZip(
  bytes: Uint8Array,
  limits: ZipLimits = ZIP_LIMITS,
): Promise<ImportZip> {
  if (bytes.length > limits.archiveBytes)
    throw unsafe(`The archive is larger than ${limits.archiveBytes} bytes`)
  const directory = isZip(bytes) ? centralDirectory(bytes, limits) : undefined
  if (!directory) throw new ImportError('unreadable', 'The file is not a readable ZIP archive')
  const known = new Set<string>()
  for (const entry of directory) {
    safeZipPath(entry.name)
    if (entry.symlink) throw unsafe(`An archive entry is a symbolic link: ${entry.name}`)
    const key = entry.name.normalize('NFC').toLowerCase()
    if (known.has(key)) throw unsafe(`An archive lists ${entry.name} twice`)
    known.add(key)
    if (entry.size > limits.entryBytes)
      throw unsafe(`${entry.name} is larger than ${limits.entryBytes} bytes`)
  }
  const { default: JSZip } = await import('jszip')
  let zip: Awaited<ReturnType<typeof JSZip.loadAsync>>
  try {
    zip = await JSZip.loadAsync(bytes)
  } catch (error) {
    throw new ImportError('unreadable', `The archive cannot be read: ${(error as Error).message}`)
  }
  // JSZip resolves `..` in names it loads; the name the archive wrote is what decides.
  for (const file of Object.values(zip.files)) {
    const written = (file as { unsafeOriginalName?: string }).unsafeOriginalName ?? file.name
    safeZipPath(written)
  }
  const paths = directory.filter((entry) => !entry.name.endsWith('/')).map((entry) => entry.name)
  const available = new Set(paths)
  let produced = 0
  const read = (path: string) =>
    new Promise<Uint8Array>((resolve, reject) => {
      const file = available.has(path) ? zip.file(path) : null
      if (!file) {
        reject(new ImportError('unreadable', `The archive has no entry ${path}`))
        return
      }
      // JSZip exposes this streaming API at run time but omits it from its declaration.
      const internalStream: (type: 'uint8array') => ByteStream = Reflect.get(file, 'internalStream')
      const stream = internalStream.call(file, 'uint8array')
      const chunks: Uint8Array[] = []
      let size = 0
      let done = false
      const stop = (error: Error) => {
        if (done) return
        done = true
        stream.pause()
        reject(error)
      }
      stream.on('data', (chunk) => {
        if (done) return
        size += chunk.length
        produced += chunk.length
        if (size > limits.entryBytes)
          stop(unsafe(`${path} decompresses to more than ${limits.entryBytes} bytes`))
        else if (produced > limits.totalBytes)
          stop(unsafe(`The archive decompresses to more than ${limits.totalBytes} bytes`))
        else chunks.push(chunk)
      })
      stream.on('error', (error) =>
        stop(new ImportError('unreadable', `${path} cannot be read: ${error.message}`)),
      )
      stream.on('end', () => {
        if (done) return
        done = true
        const result = new Uint8Array(size)
        let at = 0
        for (const chunk of chunks) {
          result.set(chunk, at)
          at += chunk.length
        }
        resolve(result)
      })
      stream.resume()
    })
  return {
    paths,
    has: (path) => available.has(path),
    read,
    async readText(path) {
      try {
        return new TextDecoder('utf-8', { fatal: true }).decode(await read(path))
      } catch (error) {
        if (error instanceof ImportError) throw error
        throw new ImportError('unreadable', `${path} is not UTF-8 text`)
      }
    },
  }
}
