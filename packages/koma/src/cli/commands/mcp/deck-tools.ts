import { resolvedKomaSlot } from '../../../core/lang/semantics/slot-placement'
import { isContainer, type Node, text as nodeText, textOf, walk } from '../../../core/lang/tree'
import { type Document, deckTitle, type Slide } from '../../../core/model/deck'
import { documentType } from '../../../core/model/page'
import { type MemoSummary, memosField, notesText } from '../../../core/model/speaker/page-reads'
import { measureDeckSpeech } from '../../../io/public/speech/mcp'
import { referenceToolResult } from '../../reference'
import { versionOf } from '../common'
import { FILE_MCP_TOOLS } from '../mcp-file-tools'
import { decodeManagedBytes, type LoadedDeck, type ManagedFile, ToolReadError } from './files'
import { isPlainObject, toolError, toolSuccess } from './rpc'

/** MCP-010: non-render, non-propose tool calls per minute per connection. */
const RATE_LIMIT_CALLS = 120
const RATE_LIMIT_WINDOW_MS = 60_000
/** MCP-010: maximum UTF-8 byte length returned by `koma_get_document { includeSource: true }`. */
const MAX_SOURCE_BYTES = 2 * 1024 * 1024

interface PageElementInfo {
  readonly id?: string
  readonly kind: string
  readonly slot?: string
  readonly startLine: number
  readonly endLine: number
}

interface PageSummary {
  readonly page: number
  readonly layout: string
  readonly title: string
  readonly from: number
  readonly to: number
  readonly memos?: MemoSummary[]
}

interface PageDetail {
  readonly page: number
  readonly layout: string
  readonly startLine: number
  readonly endLine: number
  readonly source: string
  readonly elements: PageElementInfo[]
  readonly notes?: string
  readonly memos?: MemoSummary[]
}

export interface McpSessionOptions {
  /** Clock for MCP-010 rate limiting; defaults to Date.now. */
  now?: () => number
}

const ALLOWED_TOOL_NAMES = new Set<string>(FILE_MCP_TOOLS.map((tool) => tool.name))

/** Builds a 1-based line lookup for LF-normalized text. */
function lineStartsOf(text: string): number[] {
  const starts = [0]
  for (let i = 0; i < text.length; i += 1) {
    if (text.charCodeAt(i) === 10) starts.push(i + 1)
  }
  return starts
}

/** 1-based line number containing UTF-16 offset `offset`. */
function lineAt(starts: readonly number[], offset: number): number {
  let lo = 0
  let hi = starts.length - 1
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1
    if ((starts[mid] ?? 0) <= offset) lo = mid
    else hi = mid - 1
  }
  return lo + 1
}

function lineSpan(
  starts: readonly number[],
  from: number,
  to: number,
): { startLine: number; endLine: number } {
  const startLine = lineAt(starts, from)
  const endLine = to > from ? lineAt(starts, to - 1) : startLine
  return { startLine, endLine }
}

function slideTitle(slide: Slide): string {
  const titleBox = slide.content.boxes.find(
    (box) => box.koma?.tag === 'title' || box.koma?.slot === 'title',
  )
  return titleBox ? textOf(titleBox.node).trim() : ''
}

function pageRangeOf(slide: Slide): { from: number; to: number } {
  if (slide.source) return slide.source
  return { from: slide.from, to: slide.to }
}

function documentSizeOf(deck: Document): string {
  const raw = deck.frontmatter.data.size
  if (typeof raw === 'string' && raw.trim()) return raw.trim()
  if (deck.page.width === 1920 && deck.page.height === 1080) return '16:9'
  if (deck.page.width === 1440 && deck.page.height === 1080) return '4:3'
  return `${deck.page.width}x${deck.page.height}`
}

function pageElementsOf(slide: Slide, starts: readonly number[]): PageElementInfo[] {
  const found: Array<{ from: number; info: PageElementInfo }> = []
  walk(slide.content.root, (node: Node) => {
    if (node === slide.content.root) return true
    if (!isContainer(node) || !node.src) return true
    if (nodeText(node, 'role') === 'notes') return false
    const absFrom = slide.from + node.src.from
    const absTo = slide.from + node.src.to
    const { startLine, endLine } = lineSpan(starts, absFrom, absTo)
    const id = nodeText(node, 'id')
    const slot = resolvedKomaSlot(node)
    found.push({
      from: absFrom,
      info: {
        ...(id !== undefined ? { id } : {}),
        kind: nodeText(node, 'name') ?? 'box',
        ...(slot !== undefined ? { slot } : {}),
        startLine,
        endLine,
      },
    })
    return true
  })
  found.sort((a, b) => a.from - b.from)
  return found.map((item) => item.info)
}

function resolveDocument(
  docs: ReadonlyMap<string, ManagedFile>,
  requested: unknown,
): { ok: true; entry: ManagedFile } | { ok: false; error: ReturnType<typeof toolError> } {
  if (requested === undefined) {
    if (docs.size === 1) {
      const only = docs.values().next().value
      if (only) return { ok: true, entry: only }
    }
    return {
      ok: false,
      error: toolError(
        'usage',
        'Multiple documents are open; specify document from koma_list_documents.',
      ),
    }
  }
  if (typeof requested !== 'string' || requested.length === 0) {
    return { ok: false, error: toolError('usage', 'document must be a non-empty string.') }
  }
  const entry = docs.get(requested)
  if (!entry) {
    return {
      ok: false,
      error: toolError('no-document', 'Document is not open in this server.'),
    }
  }
  return { ok: true, entry }
}

/** File-mode tool state and dispatch for one connection (MCP-004, MCP-010, MCP-011). */
export function createFileToolCaller(entries: readonly ManagedFile[], options: McpSessionOptions) {
  const docs = new Map<string, ManagedFile>(entries.map((entry) => [entry.id, entry]))
  const cache = new Map<string, LoadedDeck>()
  const now = options.now ?? Date.now
  const callTimestamps: number[] = []

  async function readManaged(entry: ManagedFile): Promise<LoadedDeck> {
    let bytes: Uint8Array
    try {
      bytes = entry.readBytes()
    } catch {
      throw new ToolReadError('no-document', 'Document is unavailable.')
    }
    const digest = versionOf(bytes)
    const cached = cache.get(entry.id)
    if (cached && cached.digest === digest) return cached
    const loaded = await decodeManagedBytes(entry, bytes, digest)
    cache.set(entry.id, loaded)
    return loaded
  }

  function checkRateLimit(): { ok: true } | { ok: false; retryAfter: number } {
    const current = now()
    while (callTimestamps.length > 0 && current - (callTimestamps[0] ?? 0) >= RATE_LIMIT_WINDOW_MS)
      callTimestamps.shift()
    if (callTimestamps.length >= RATE_LIMIT_CALLS) {
      const oldest = callTimestamps[0] ?? current
      const remainingMs = Math.max(1, RATE_LIMIT_WINDOW_MS - (current - oldest))
      return { ok: false, retryAfter: Math.ceil(remainingMs / 1000) }
    }
    callTimestamps.push(current)
    return { ok: true }
  }

  async function callTool(name: string, args: unknown) {
    const rate = checkRateLimit()
    if (!rate.ok) {
      return toolError('limit', 'Rate limit exceeded for MCP tool calls.', {
        retryAfter: rate.retryAfter,
      })
    }
    if (!ALLOWED_TOOL_NAMES.has(name)) {
      return toolError('not-allowed', 'Tool is not allowed in read-only CLI mode.')
    }
    if (args !== undefined && !isPlainObject(args)) {
      return toolError('usage', 'Tool arguments must be an object.')
    }
    const params = args ?? {}

    try {
      // The writing reference reads no document (MCP-011).
      if (name === 'koma_get_reference') return referenceToolResult(params)

      if (name === 'koma_list_documents') {
        const documents = []
        for (const entry of entries) {
          const loaded = await readManaged(entry)
          documents.push({
            document: entry.id,
            title: deckTitle(loaded.deck) ?? '',
            pageCount: loaded.deck.slides.length,
            digest: loaded.digest,
            dirty: false,
          })
        }
        return toolSuccess({ documents })
      }

      if (name === 'koma_get_document') {
        const resolved = resolveDocument(docs, params.document)
        if (!resolved.ok) return resolved.error
        if (params.includeSource !== undefined && typeof params.includeSource !== 'boolean') {
          return toolError('usage', 'includeSource must be a boolean.')
        }
        const loaded = await readManaged(resolved.entry)
        const includeSource = params.includeSource === true
        if (includeSource && Buffer.byteLength(loaded.text, 'utf8') > MAX_SOURCE_BYTES) {
          return toolError(
            'limit',
            'Document source exceeds the 2 MB limit; use koma_get_pages to read page by page.',
          )
        }
        const starts = lineStartsOf(loaded.text)
        const pages: PageSummary[] = loaded.deck.slides.map((slide, index) => {
          const range = pageRangeOf(slide)
          const span = lineSpan(starts, range.from, range.to)
          return {
            page: index + 1,
            layout: slide.pageLayout ?? 'content',
            title: slideTitle(slide),
            from: span.startLine,
            to: span.endLine,
            ...memosField(slide, loaded.deck.page, (offset) => lineAt(starts, offset)),
          }
        })
        const rawTheme = loaded.deck.frontmatter.data.theme
        return toolSuccess({
          digest: loaded.digest,
          title: deckTitle(loaded.deck) ?? '',
          type: documentType(loaded.deck.page),
          size: documentSizeOf(loaded.deck),
          theme:
            typeof rawTheme === 'string' && rawTheme.trim() ? rawTheme.trim() : loaded.deck.theme,
          pageCount: loaded.deck.slides.length,
          pages,
          ...(includeSource ? { source: loaded.text } : {}),
        })
      }

      if (name === 'koma_measure_speech') {
        const resolved = resolveDocument(docs, params.document)
        if (!resolved.ok) return resolved.error
        const { deck, digest } = await readManaged(resolved.entry)
        const result = await measureDeckSpeech(deck, digest, params, async (pages) => {
          const [{ runSpeech, speechError }, { speechDirectories }] = await Promise.all([
            import('../../../io/public/speech/service'),
            import('../../../io/public/speech/storage'),
          ])
          const result = await runSpeech(
            { operation: 'measure', pages },
            speechDirectories(),
          ).catch((error: unknown) => {
            throw speechError(error)
          })
          if (!Array.isArray(result)) throw new Error('Expected measurements')
          return result
        })
        if (!result.ok) return toolError(result.reason, result.message)
        const { ok: _ok, ...speech } = result
        return toolSuccess(speech)
      }

      if (name === 'koma_get_pages') {
        const resolved = resolveDocument(docs, params.document)
        if (!resolved.ok) return resolved.error
        if (!Array.isArray(params.pages) || params.pages.length === 0) {
          return toolError('usage', 'pages must be a non-empty array of 1-based page numbers.')
        }
        const loaded = await readManaged(resolved.entry)
        const total = loaded.deck.slides.length
        const requestedPages: number[] = []
        for (const item of params.pages) {
          if (typeof item !== 'number' || !Number.isInteger(item) || item < 1 || item > total) {
            return toolError('usage', 'Page number is out of range.')
          }
          requestedPages.push(item)
        }
        const starts = lineStartsOf(loaded.text)
        const pages: PageDetail[] = []
        for (const pageNumber of requestedPages) {
          const slide = loaded.deck.slides[pageNumber - 1]
          if (!slide) {
            return toolError('usage', 'Page number is out of range.')
          }
          const range = pageRangeOf(slide)
          const { startLine, endLine } = lineSpan(starts, range.from, range.to)
          const notes = notesText(slide)
          pages.push({
            page: pageNumber,
            layout: slide.pageLayout ?? 'content',
            startLine,
            endLine,
            source: loaded.text.slice(range.from, range.to),
            elements: pageElementsOf(slide, starts),
            ...(notes !== undefined ? { notes } : {}),
            ...memosField(slide, loaded.deck.page, (offset) => lineAt(starts, offset)),
          })
        }
        return toolSuccess({
          digest: loaded.digest,
          pages,
        })
      }

      return toolError('not-allowed', 'Tool is not allowed in read-only CLI mode.')
    } catch (error) {
      if (error instanceof ToolReadError) {
        return toolError(error.reason, error.message)
      }
      return toolError('internal', 'Failed to read document.')
    }
  }

  return callTool
}
