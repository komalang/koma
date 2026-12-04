/**
 * `koma mcp <file>...` (MCP-001, MCP-004, MCP-010, MCP-011, AGT-001): read-only stdio MCP server
 * over explicitly named deck files, using the Koma parser directly and loopback-only speech.
 */

import { type Env, Failure, versionOf } from './common'
import { createFileToolCaller, type McpSessionOptions } from './mcp/deck-tools'
import { decodeManagedBytes, type ManagedFile, openManagedFiles, ToolReadError } from './mcp/files'
import { createFileRpcHandler } from './mcp/rpc'

export type { McpSessionOptions } from './mcp/deck-tools'
export { pinReadOnlyFile } from './mcp/files'

/**
 * Stateful read-only MCP JSON-RPC handler for one stdio session.
 * Exposed for direct unit testing alongside full stdio stream tests.
 */
export function createMcpHandler(
  env: Env,
  files: readonly string[],
  options: McpSessionOptions = {},
  preopenedEntries?: readonly ManagedFile[],
) {
  const entries = preopenedEntries ?? openManagedFiles(env, files)
  return createFileRpcHandler(createFileToolCaller(entries, options))
}

/** Runs `koma mcp <file>...` over stdio (MCP-001, MCP-011). */
export async function mcp(
  env: Env,
  files: readonly string[],
  options: McpSessionOptions = {},
): Promise<number> {
  if (files.length === 0) {
    throw new Failure('usage', 'koma mcp: one or more files')
  }
  const entries = openManagedFiles(env, files)
  // Validate every named regular file upfront before accepting stdio messages.
  for (const entry of entries) {
    let bytes: Uint8Array
    try {
      bytes = entry.readBytes()
    } catch {
      throw new Failure('io', 'koma mcp: cannot read document')
    }
    try {
      await decodeManagedBytes(entry, bytes, versionOf(bytes))
    } catch (error) {
      const message = error instanceof ToolReadError ? error.message : 'cannot decode document'
      throw new Failure('io', `koma mcp: ${message}`)
    }
  }
  if (!env.stdin) {
    throw new Failure('internal', 'koma mcp: standard input is not available')
  }

  const handle = createMcpHandler(env, files, options, entries)
  const decoder = new TextDecoder('utf-8')
  let buffer = ''

  const processLine = async (rawLine: string) => {
    const line = rawLine.endsWith('\r') ? rawLine.slice(0, -1) : rawLine
    if (line.trim().length === 0) return
    let parsed: unknown
    try {
      parsed = JSON.parse(line)
    } catch {
      env.stdout(
        `${JSON.stringify({
          jsonrpc: '2.0',
          id: null,
          error: { code: -32700, message: 'Parse error' },
        })}\n`,
      )
      return
    }
    const response = await handle(parsed)
    if (response !== undefined) {
      env.stdout(`${JSON.stringify(response)}\n`)
    }
  }

  for await (const chunk of env.stdin) {
    buffer += typeof chunk === 'string' ? chunk : decoder.decode(chunk, { stream: true })
    let newline = buffer.indexOf('\n')
    while (newline !== -1) {
      const line = buffer.slice(0, newline)
      buffer = buffer.slice(newline + 1)
      await processLine(line)
      newline = buffer.indexOf('\n')
    }
  }
  buffer += decoder.decode()
  if (buffer.trim().length > 0) {
    await processLine(buffer)
  }

  return 0
}
