/**
 * The Language Server behind `koma lsp` (CLI-018): JSON-RPC over the base protocol, full-text
 * synchronisation, and diagnostics, formatting, outline, completion and hover from the language
 * core. Positions are UTF-16, the encoding every client supports. Requests are answered in order.
 */
import { fileURLToPath } from 'node:url'
import type { Env } from '../common'
import { lintFindings, readDeckTheme, themeOf } from '../findings'
import { sourceFindings } from '../lint'
import { isPlainObject } from '../mcp/rpc'
import { completion, hover } from './assist'
import {
  type Analysed,
  analyse,
  type DocumentTheme,
  diagnostics,
  formatting,
  type SourceFinding,
} from './document'
import { documentSymbols } from './outline'
import type { LspPosition } from './positions'

type Message = Record<string, unknown>
type Id = string | number | null

const SERVER_VERSION = '0.0.0'
/** JSON-RPC and Language Server error codes. */
const ERROR = {
  invalidRequest: -32600,
  methodNotFound: -32601,
  invalidParams: -32602,
  internal: -32603,
  notInitialized: -32002,
} as const

interface Held {
  version: number
  analysed: Analysed
  findings?: readonly SourceFinding[]
}

/** The local file a `file:` URI names; nothing is read for another scheme. */
function fileOf(uri: string): string | undefined {
  if (!uri.startsWith('file:')) return undefined
  try {
    return fileURLToPath(uri)
  } catch {
    return undefined
  }
}

const positionOf = (value: unknown): LspPosition | undefined =>
  isPlainObject(value) &&
  Number.isInteger(value.line) &&
  Number.isInteger(value.character) &&
  typeof value.line === 'number' &&
  typeof value.character === 'number'
    ? { line: value.line, character: value.character }
    : undefined

const uriOf = (params: unknown): string | undefined =>
  isPlainObject(params) &&
  isPlainObject(params.textDocument) &&
  typeof params.textDocument.uri === 'string'
    ? params.textDocument.uri
    : undefined

export function createLspServer(env: Env, send: (message: Message) => void) {
  const documents = new Map<string, Held>()
  let state: 'new' | 'running' | 'shutdown' = 'new'
  let exitCode: number | undefined

  /** What `koma lint` finds in the text the editor holds, read beside the file it names. */
  const findingsOf = async (uri: string, held: Held) => {
    const file = fileOf(uri)
    const { text } = held.analysed
    if (held.findings) return held.findings
    try {
      held.findings = file
        ? await sourceFindings(env, file, text)
        : lintFindings('untitled.koma', text, false)
    } catch (error) {
      // What is beside the file could not be read (an unsaved file, a folder that went away):
      // the source alone is still checked.
      env.stderr(`koma lsp: ${error instanceof Error ? error.message : String(error)}\n`)
      held.findings = lintFindings(file ?? 'untitled.koma', text, false)
    }
    return held.findings
  }
  const themeFor = (uri: string, held: Held): DocumentTheme => {
    const file = fileOf(uri)
    const { text } = held.analysed
    return themeOf(file ?? 'untitled.koma', text, file ? readDeckTheme(env, file, text) : undefined)
      .selectedTheme
  }
  const publish = async (uri: string) => {
    const held = documents.get(uri)
    if (!held) return send(notification(uri, undefined, []))
    const findings = await findingsOf(uri, held)
    // A newer text arrived while this one was read: its own diagnostics follow.
    if (documents.get(uri) !== held) return
    send(notification(uri, held.version, diagnostics(held.analysed, findings)))
  }
  const notification = (uri: string, version: number | undefined, list: unknown[]) => ({
    jsonrpc: '2.0',
    method: 'textDocument/publishDiagnostics',
    params: { uri, ...(version === undefined ? {} : { version }), diagnostics: list },
  })
  const hold = (uri: string, version: unknown, text: string) => {
    documents.set(uri, {
      version: typeof version === 'number' ? version : 0,
      analysed: analyse(text),
    })
  }

  const notifications: Record<string, (params: unknown) => Promise<void> | void> = {
    'textDocument/didOpen': async (params) => {
      if (!isPlainObject(params) || !isPlainObject(params.textDocument)) return
      const { uri, version, text } = params.textDocument
      if (typeof uri !== 'string' || typeof text !== 'string') return
      hold(uri, version, text)
      await publish(uri)
    },
    'textDocument/didChange': async (params) => {
      const uri = uriOf(params)
      if (!uri || !isPlainObject(params) || !Array.isArray(params.contentChanges)) return
      // Full synchronisation: the last change holds the whole text.
      const last = params.contentChanges.at(-1)
      if (!isPlainObject(last) || typeof last.text !== 'string') return
      const version = isPlainObject(params.textDocument) ? params.textDocument.version : undefined
      hold(uri, version, last.text)
      await publish(uri)
    },
    'textDocument/didClose': async (params) => {
      const uri = uriOf(params)
      if (!uri) return
      documents.delete(uri)
      await publish(uri)
    },
  }

  const requests: Record<string, (params: unknown) => Promise<unknown> | unknown> = {
    'textDocument/formatting': (params) => {
      const held = documents.get(uriOf(params) ?? '')
      return held ? formatting(held.analysed) : null
    },
    'textDocument/documentSymbol': (params) => {
      const held = documents.get(uriOf(params) ?? '')
      return held ? documentSymbols(held.analysed) : null
    },
    'textDocument/completion': (params) => {
      const uri = uriOf(params) ?? ''
      const held = documents.get(uri)
      const at = isPlainObject(params) ? positionOf(params.position) : undefined
      if (!held || !at) return null
      return { isIncomplete: false, items: completion(held.analysed, at, themeFor(uri, held)) }
    },
    'textDocument/hover': async (params) => {
      const uri = uriOf(params) ?? ''
      const held = documents.get(uri)
      const at = isPlainObject(params) ? positionOf(params.position) : undefined
      if (!held || !at) return null
      return hover(held.analysed, at, await findingsOf(uri, held), themeFor(uri, held))
    },
  }

  const initialize = () => ({
    capabilities: {
      positionEncoding: 'utf-16',
      textDocumentSync: { openClose: true, change: 1 },
      documentFormattingProvider: true,
      documentSymbolProvider: true,
      completionProvider: { triggerCharacters: ['['] },
      hoverProvider: true,
    },
    serverInfo: { name: 'koma', version: SERVER_VERSION },
  })

  /** Why the protocol's life cycle refuses a request now, if it does. */
  const refusal = (method: string): [number, string] | undefined => {
    if (method === 'initialize')
      return state === 'new' ? undefined : [ERROR.invalidRequest, 'initialize was already received']
    if (state === 'new') return [ERROR.notInitialized, 'Server not initialized']
    if (state === 'shutdown') return [ERROR.invalidRequest, 'The server is shutting down']
    if (method !== 'shutdown' && !Object.hasOwn(requests, method))
      return [ERROR.methodNotFound, `Method not found: ${method}`]
    return undefined
  }

  /** Answers one request. */
  async function answer(id: Id, method: string, params: unknown) {
    const reply = (result: unknown) => send({ jsonrpc: '2.0', id, result })
    const fail = (code: number, text: string) =>
      send({ jsonrpc: '2.0', id, error: { code, message: text } })
    const refused = refusal(method)
    if (refused) return fail(...refused)
    if (method === 'initialize') {
      state = 'running'
      return reply(initialize())
    }
    if (method === 'shutdown') {
      state = 'shutdown'
      documents.clear()
      return reply(null)
    }
    if (!uriOf(params)) return fail(ERROR.invalidParams, 'textDocument.uri is required')
    try {
      reply(await requests[method]?.(params))
    } catch (error) {
      fail(ERROR.internal, error instanceof Error ? error.message : String(error))
    }
  }

  /** Takes one notification; it has no reply to carry an error, so the session goes on. */
  async function take(method: string, params: unknown) {
    if (method === 'exit') exitCode = state === 'shutdown' ? 0 : 1
    if (state !== 'running' || !Object.hasOwn(notifications, method)) return
    try {
      await notifications[method]?.(params)
    } catch (error) {
      env.stderr(`koma lsp: ${method}: ${error instanceof Error ? error.message : String(error)}\n`)
    }
  }

  async function handle(message: unknown): Promise<void> {
    if (!isPlainObject(message) || message.jsonrpc !== '2.0') {
      const error = { code: ERROR.invalidRequest, message: 'Invalid Request' }
      return send({ jsonrpc: '2.0', id: null, error })
    }
    const { method, params } = message
    // A reply to a request this server never sends.
    if (typeof method !== 'string') return
    if (Object.hasOwn(message, 'id')) return answer(message.id as Id, method, params)
    return take(method, params)
  }

  return {
    handle,
    /** The exit code once `exit` arrived: 0 after `shutdown`, 1 without it. */
    get exitCode() {
      return exitCode
    },
    get shutDown() {
      return state === 'shutdown'
    },
  }
}
