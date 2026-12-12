import { mcpInstructions, referenceResourceReply } from '../../reference'
import { FILE_MCP_TOOLS } from '../mcp-file-tools'

const SERVER_NAME = 'koma'
const SERVER_VERSION = '0.0.0'
const SUPPORTED_PROTOCOLS = new Set(['2025-11-25', '2025-06-18', '2025-03-26', '2024-11-05'])
const DEFAULT_PROTOCOL = '2025-06-18'

type McpReason =
  | 'no-document'
  | 'not-allowed'
  | 'no-target'
  | 'busy'
  | 'limit'
  | 'usage'
  | 'internal'

interface JsonRpcRequest {
  readonly jsonrpc?: unknown
  readonly id?: string | number | null
  readonly method?: unknown
  readonly params?: unknown
}

export function toolSuccess(payload: Record<string, unknown>) {
  return {
    content: [{ type: 'text', text: JSON.stringify(payload) }],
    structuredContent: payload,
  }
}

export function toolError(reason: McpReason, message: string, more: Record<string, unknown> = {}) {
  const payload = { reason, message, ...more }
  return {
    isError: true,
    content: [{ type: 'text', text: JSON.stringify(payload) }],
    structuredContent: payload,
  }
}

export function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/** Negotiates and handles one file-mode stdio session (MCP-001). */
export function createFileRpcHandler(callTool: (name: string, args: unknown) => Promise<unknown>) {
  let initialized = false

  return async function handleMessage(
    message: unknown,
  ): Promise<Record<string, unknown> | undefined> {
    if (!isPlainObject(message)) {
      return {
        jsonrpc: '2.0',
        id: null,
        error: { code: -32600, message: 'Invalid Request' },
      }
    }
    const req = message as JsonRpcRequest
    const hasId = Object.hasOwn(req, 'id') && req.id !== undefined
    const id = hasId ? req.id : null
    if (req.jsonrpc !== '2.0' || typeof req.method !== 'string') {
      return hasId
        ? { jsonrpc: '2.0', id, error: { code: -32600, message: 'Invalid Request' } }
        : undefined
    }

    if (req.method === 'notifications/initialized') {
      initialized = true
      return undefined
    }
    if (req.method.startsWith('notifications/')) {
      return undefined
    }
    if (!hasId) {
      return undefined
    }

    if (req.method === 'initialize') {
      initialized = true
      const params = isPlainObject(req.params) ? req.params : {}
      const requestedVersion =
        typeof params.protocolVersion === 'string' ? params.protocolVersion : undefined
      const protocolVersion =
        requestedVersion && SUPPORTED_PROTOCOLS.has(requestedVersion)
          ? requestedVersion
          : DEFAULT_PROTOCOL
      return {
        jsonrpc: '2.0',
        id,
        result: {
          protocolVersion,
          capabilities: {
            tools: { listChanged: false },
            resources: { listChanged: false },
          },
          serverInfo: {
            name: SERVER_NAME,
            version: SERVER_VERSION,
          },
          // What Koma is and where its reference is, so a client does not guess (MCP-011).
          instructions: mcpInstructions('file'),
        },
      }
    }

    if (req.method === 'ping') {
      return { jsonrpc: '2.0', id, result: {} }
    }

    if (!initialized) {
      return {
        jsonrpc: '2.0',
        id,
        error: { code: -32002, message: 'Server not initialized' },
      }
    }

    if (req.method === 'tools/list') {
      return {
        jsonrpc: '2.0',
        id,
        result: { tools: FILE_MCP_TOOLS },
      }
    }

    const resources = referenceResourceReply(req.method, req.params)
    if (resources) return { jsonrpc: '2.0', id, ...resources }

    if (req.method === 'tools/call') {
      const params = isPlainObject(req.params) ? req.params : undefined
      if (!params || typeof params.name !== 'string' || params.name.length === 0) {
        return {
          jsonrpc: '2.0',
          id,
          error: { code: -32602, message: 'Invalid params: tool name is required' },
        }
      }
      const result = await callTool(params.name, params.arguments)
      return { jsonrpc: '2.0', id, result }
    }

    return {
      jsonrpc: '2.0',
      id,
      error: { code: -32601, message: 'Method not found' },
    }
  }
}
