import type { IncomingMessage, ServerResponse } from 'node:http'
import { buildDeck } from '../../core/model/deck'
import { tableReferences } from '../../core/model/resources/table-resources'
import {
  MAX_ARCHIVE_BYTES,
  MAX_DOCUMENT_BYTES,
  MAX_SOURCE_BYTES,
} from '../../io/public/document-assets'
import { type localFiles, resourceType } from '../local-files'
import { collectLocalThemePackage, UnverifiedThemeFont } from '../local-theme-package'

export async function body(request: IncomingMessage, limit = 16 * 1024 * 1024) {
  const chunks: Buffer[] = []
  let size = 0
  for await (const chunk of request) {
    size += chunk.length
    if (size > limit) throw new Error('Request is too large')
    chunks.push(chunk)
  }
  return Buffer.concat(chunks)
}

export async function serveDocumentRoute({
  file,
  app,
  files,
  route,
  method,
  url,
  request,
  response,
  send,
}: {
  file: string
  app: string
  files: Awaited<ReturnType<typeof localFiles>>
  route: string
  method: string | undefined
  url: URL
  request: IncomingMessage
  response: ServerResponse
  send: (status: number, value: string) => void
}) {
  if (route === 'theme-package' && method === 'POST') {
    if (url.search) return send(400, 'Theme paths cannot be requested directly')
    const expected = request.headers['if-match']
    if (typeof expected !== 'string') return send(428, 'Read revision required')
    const input = await body(request)
    if (input.length > MAX_SOURCE_BYTES * 6 + 2048) return send(400, 'Source is too large')
    const value: unknown = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(input))
    if (
      !value ||
      typeof value !== 'object' ||
      !('source' in value) ||
      typeof value.source !== 'string'
    )
      return send(400, 'Invalid request')
    if (Buffer.byteLength(value.source, 'utf8') > MAX_SOURCE_BYTES)
      return send(400, 'Source is too large')
    try {
      const snapshot = await collectLocalThemePackage(file, app, value.source, expected)
      response.setHeader('Content-Type', 'application/json')
      return response.end(
        JSON.stringify(
          snapshot.map((item) => ({
            path: item.path,
            bytes: Buffer.from(item.bytes).toString('base64'),
          })),
        ),
      )
    } catch (error) {
      if (error instanceof UnverifiedThemeFont) return send(422, 'unverified-font')
      throw error
    }
  }
  // No caller-supplied path: only this document revision chooses its theme source.
  if (route === 'theme' && method === 'GET') {
    if (url.search) return send(400, 'Theme paths cannot be requested directly')
    const expected = request.headers['if-match']
    if (typeof expected !== 'string') return send(428, 'Read revision required')
    const document = await files.read(files.name)
    if (expected !== document.revision) return send(409, 'Document changed; read it again')
    const source = new TextDecoder('utf-8', { fatal: true }).decode(document.bytes)
    const reference = buildDeck(source, undefined).themeFolder
    response.setHeader('Content-Type', 'application/json')
    if (!reference || (/\.koma$/i.test(reference) && !/(?:^|\/)theme\.koma$/i.test(reference)))
      return response.end('null')
    const path = /(?:^|\/)theme\.koma$/i.test(reference) ? reference : `${reference}/theme.koma`
    try {
      const { bytes, version } = await files.readTheme(path)
      return response.end(
        JSON.stringify({
          path,
          text: new TextDecoder('utf-8', { fatal: true }).decode(bytes),
          bytes: bytes.toString('base64'),
          sha256: version,
        }),
      )
    } catch (error) {
      // Missing theme sources return null so default rendering applies without reading legacy fallback files.
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return response.end('null')
      throw error
    }
  }
  if (route === 'table' && method === 'POST') {
    const expected = request.headers['if-match']
    if (typeof expected !== 'string') return send(428, 'Read revision required')
    const document = await files.read(files.name)
    if (expected !== document.revision) return send(409, 'Document changed; read it again')
    const input = await body(request)
    // JSON may expand each source character into a six-byte escape.
    if (input.length > MAX_SOURCE_BYTES * 6 + 2048) return send(400, 'Source is too large')
    const value: unknown = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(input))
    if (
      !value ||
      typeof value !== 'object' ||
      !('source' in value) ||
      typeof value.source !== 'string' ||
      !('path' in value) ||
      typeof value.path !== 'string'
    )
      return send(400, 'Invalid request')
    if (Buffer.byteLength(value.source, 'utf8') > MAX_SOURCE_BYTES)
      return send(400, 'Source is too large')
    const deck = buildDeck(value.source, undefined)
    const requested = deck.slides.flatMap((slide) => tableReferences(slide.content.root))
    if (!requested.some((ref) => ref.path === value.path)) return send(403, 'CSV is not referenced')
    const result = await files.readTable(value.path)
    if ((await files.read(files.name)).revision !== expected)
      return send(409, 'Document changed; read it again')
    response.setHeader('Content-Type', 'text/csv; charset=utf-8')
    return response.end(result.bytes)
  }
  if (route === 'resource' && method === 'GET' && 'x-koma-image-stamp' in request.headers) {
    const stamp = request.headers['x-koma-image-stamp']
    if (typeof stamp !== 'string' || stamp.length > 256) return send(400, 'Invalid image stamp')
    const path = url.searchParams.get('path') ?? ''
    const value = await files.readImage(path, stamp)
    response.setHeader('X-Koma-Image-Stamp', value.stamp)
    if (!value.bytes) return send(304, '')
    response.setHeader('Content-Type', resourceType(path) ?? 'application/octet-stream')
    response.setHeader('X-Koma-Version', value.version ?? '')
    return response.end(value.bytes)
  }
  if ((route === 'document' || route === 'resource') && method === 'GET') {
    const path = route === 'document' ? files.name : (url.searchParams.get('path') ?? '')
    const value = await files.read(path)
    response.setHeader(
      'Content-Type',
      route === 'document'
        ? 'application/octet-stream'
        : (resourceType(path) ?? 'application/octet-stream'),
    )
    response.setHeader('X-Koma-Version', route === 'document' ? value.revision : value.version)
    response.setHeader('X-Koma-Modified', String(value.lastModified))
    return response.end(value.bytes)
  }
  if (route === 'document' && method === 'PUT') {
    const version = request.headers['if-match']
    if (typeof version !== 'string') return send(428, 'Read revision required')
    const limit = files.isPackage ? MAX_ARCHIVE_BYTES : MAX_SOURCE_BYTES
    const next = await files.writeDocument(await body(request, limit), version)
    response.setHeader('X-Koma-Version', next)
    return send(204, '')
  }
  // Edit Theme (FP-019): the server names the new `themes/<name>/` folder; the request only
  // brings the copy's bytes, checked against the document revision the page last read.
  if (route === 'theme-copy' && method === 'POST') {
    if (url.search) return send(400, 'Theme paths cannot be requested directly')
    const expected = request.headers['if-match']
    if (typeof expected !== 'string') return send(428, 'Read revision required')
    if ((await files.read(files.name)).revision !== expected)
      return send(409, 'Document changed; read it again')
    const input = await body(request, Math.ceil(MAX_DOCUMENT_BYTES / 3) * 4 + 1024 * 1024)
    const value: unknown = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(input))
    if (
      !value ||
      typeof value !== 'object' ||
      !('name' in value) ||
      typeof value.name !== 'string' ||
      value.name.length > 200 ||
      !('files' in value) ||
      !Array.isArray(value.files)
    )
      return send(400, 'Invalid request')
    const copy = value.files.map((item: unknown) => {
      if (
        !item ||
        typeof item !== 'object' ||
        !('path' in item) ||
        typeof item.path !== 'string' ||
        !('bytes' in item) ||
        typeof item.bytes !== 'string' ||
        !/^[A-Za-z0-9+/]*={0,2}$/.test(item.bytes)
      )
        throw Error('Invalid theme copy file')
      return { path: item.path, bytes: Buffer.from(item.bytes, 'base64') }
    })
    if ((await files.read(files.name)).revision !== expected)
      return send(409, 'Document changed; read it again')
    const result = await files.createThemeCopy(value.name, copy)
    response.setHeader('Content-Type', 'application/json')
    return response.end(JSON.stringify(result))
  }
  if (route === 'table-asset' && method === 'PUT') {
    const expected = request.headers['if-match']
    if (typeof expected !== 'string') return send(428, 'Read revision required')
    if ((await files.read(files.name)).revision !== expected)
      return send(409, 'Document changed; read it again')
    const bytes = await body(request)
    if ((await files.read(files.name)).revision !== expected)
      return send(409, 'Document changed; read it again')
    const path = await files.createTableAsset(url.searchParams.get('name') ?? '', bytes)
    response.setHeader('Content-Type', 'application/json')
    return response.end(JSON.stringify(path))
  }
  if (route === 'asset' && method === 'PUT') {
    await files.createAsset(url.searchParams.get('path') ?? '', await body(request))
    return send(201, '')
  }
  return send(405, 'Unsupported operation')
}
