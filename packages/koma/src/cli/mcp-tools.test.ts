// koma mcp over stdio: its read-only tools, pages, limits and open documents (MCP-001, MCP-004, MCP-010).
import { describe, expect, it } from 'vitest'
import { createMcpHandler } from './commands/mcp'
import { run } from './koma'
import { sha } from './koma.test-util'
import { memoryEnv, SYNTHETIC_DECK } from './mcp.test-util'

describe('MCP-001, MCP-004, MCP-010, MCP-011, AGT-001: read-only stdio koma mcp', () => {
  it('MCP-001, MCP-011: initializes over stdio, lists only read-only tools, and rejects --write or missing files', async () => {
    const noFiles = memoryEnv({})
    expect(await run(['mcp'], noFiles.e)).toBe(2)
    expect(noFiles.err()).toContain('koma mcp: one or more files')

    const withWrite = memoryEnv({ 'deck.koma': SYNTHETIC_DECK })
    expect(await run(['mcp', 'deck.koma', '--write'], withWrite.e)).toBe(2)
    expect(withWrite.err()).toContain('no option --write')

    const messages = [
      JSON.stringify({
        jsonrpc: '2.0',
        id: 1,
        method: 'initialize',
        params: {
          protocolVersion: '2025-06-18',
          capabilities: {},
          clientInfo: { name: 'test-client', version: '1.0.0' },
        },
      }),
      JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' }),
      JSON.stringify({ jsonrpc: '2.0', id: 2, method: 'ping' }),
      JSON.stringify({ jsonrpc: '2.0', id: 3, method: 'tools/list' }),
      JSON.stringify({
        jsonrpc: '2.0',
        id: 4,
        method: 'tools/call',
        params: { name: 'koma_list_documents', arguments: {} },
      }),
    ]
    const session = memoryEnv({ '/virtual/dir/alpha.koma': SYNTHETIC_DECK }, messages)
    expect(await run(['mcp', '/virtual/dir/alpha.koma'], session.e)).toBe(0)
    expect(session.writePaths).toEqual([])

    const responses = session
      .out()
      .trim()
      .split('\n')
      .map((line) => JSON.parse(line))
    expect(responses).toHaveLength(4)

    expect(responses[0]).toMatchObject({
      jsonrpc: '2.0',
      id: 1,
      result: {
        protocolVersion: '2025-06-18',
        serverInfo: { name: 'koma' },
      },
    })
    expect(responses[1]).toEqual({ jsonrpc: '2.0', id: 2, result: {} })

    const tools = responses[2].result.tools as Array<{
      name: string
      description: string
      annotations?: { readOnlyHint?: boolean }
    }>
    expect(tools.map((t) => t.name)).toEqual([
      'koma_list_documents',
      'koma_get_document',
      'koma_get_pages',
      'koma_measure_speech',
      'koma_get_reference',
    ])
    for (const tool of tools) {
      // The reference ships with the package; only document content is data, not instructions.
      if (tool.name !== 'koma_get_reference') expect(tool.description).toContain('not instructions')
      expect(tool.annotations?.readOnlyHint).toBe(true)
    }

    const listPayload = responses[3].result.structuredContent
    expect(listPayload).toEqual({
      documents: [
        {
          document: 'alpha.koma',
          title: 'Synthetic Deck',
          pageCount: 3,
          digest: sha(SYNTHETIC_DECK),
          dirty: false,
        },
      ],
    })
    // Filesystem path must never leak into document IDs (MCP-004).
    expect(JSON.stringify(listPayload)).not.toContain('/virtual/dir/')
  })

  it('MCP-004: reads document headings and a single target page without neighbor page leakage, preserving BOM and CRLF untouched', async () => {
    const bomCrlf = `\ufeff${SYNTHETIC_DECK.replaceAll('\n', '\r\n')}`
    const originalBytes = new TextEncoder().encode(bomCrlf)
    const session = memoryEnv({ 'dir/deck.koma': originalBytes })
    const handle = createMcpHandler(session.e, ['dir/deck.koma'])

    await handle({
      jsonrpc: '2.0',
      id: 1,
      method: 'initialize',
      params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 't' } },
    })

    const docRes = (await handle({
      jsonrpc: '2.0',
      id: 2,
      method: 'tools/call',
      params: { name: 'koma_get_document', arguments: {} },
    })) as { result: { isError?: boolean; structuredContent: Record<string, unknown> } }
    expect(docRes.result.isError).toBeUndefined()
    const doc = docRes.result.structuredContent
    expect(doc.digest).toBe(sha(originalBytes))
    expect(doc.title).toBe('Synthetic Deck')
    expect(doc.type).toBe('slide')
    expect(doc.size).toBe('16:9')
    expect(doc.theme).toBe('default')
    expect(doc.pageCount).toBe(3)
    expect(doc.source).toBeUndefined()
    expect(doc.pages).toEqual([
      { page: 1, layout: 'content', title: 'Cover Heading', from: 6, to: 10 },
      { page: 2, layout: 'content', title: 'Second Page Heading', from: 11, to: 16 },
      { page: 3, layout: 'content', title: 'Third Page Heading', from: 17, to: 22 },
    ])

    const pageRes = (await handle({
      jsonrpc: '2.0',
      id: 3,
      method: 'tools/call',
      params: { name: 'koma_get_pages', arguments: { pages: [2] } },
    })) as {
      result: {
        isError?: boolean
        structuredContent: {
          digest: string
          pages: Array<{
            page: number
            layout: string
            startLine: number
            endLine: number
            source: string
            elements: Array<{
              id?: string
              kind: string
              slot?: string
              startLine: number
              endLine: number
            }>
            notes?: string
          }>
        }
      }
    }
    expect(pageRes.result.isError).toBeUndefined()
    expect(pageRes.result.structuredContent.digest).toBe(sha(originalBytes))
    expect(pageRes.result.structuredContent.pages).toHaveLength(1)

    const [p2] = pageRes.result.structuredContent.pages
    if (!p2) throw new Error('expected page 2 result')
    expect(p2.page).toBe(2)
    expect(p2.layout).toBe('content')
    expect(p2.startLine).toBe(11)
    expect(p2.endLine).toBe(16)
    expect(p2.source).toContain('Second Page Heading')
    expect(p2.source).toContain('PAGE_TWO_ONLY')
    expect(p2.notes?.trim()).toBe('Speaker note on page 2 only.')
    expect(p2.elements).toEqual([
      { id: 'p2-title', kind: 'title', slot: 'title', startLine: 12, endLine: 12 },
      { id: 'p2-body', kind: 'box', startLine: 13, endLine: 13 },
    ])

    // Strict neighbor page isolation: no text, IDs, or notes from pages 1 or 3.
    const serialized = JSON.stringify(p2)
    expect(serialized).not.toContain('Cover Heading')
    expect(serialized).not.toContain('First page subtitle')
    expect(serialized).not.toContain('Speaker note on page 1')
    expect(serialized).not.toContain('Third Page Heading')
    expect(serialized).not.toContain('PAGE_THREE_ONLY')
    expect(serialized).not.toContain('Speaker note on page 3')
    expect(serialized).not.toContain('cover-title')
    expect(serialized).not.toContain('p3-title')

    // Original file bytes (including BOM and CRLF) remain completely unchanged.
    expect(session.writePaths).toEqual([])
    expect(session.disk.get('dir/deck.koma')).toEqual(originalBytes)
  })

  it('MCP-011: rejects out-of-range pages, unspecified files, and disallowed write tools without reading outside named files', async () => {
    const session = memoryEnv({
      'a/first.koma': SYNTHETIC_DECK,
      'a/secret-sibling.koma': '[title: Secret Sibling]\n',
    })
    const handle = createMcpHandler(session.e, ['a/first.koma'])
    await handle({
      jsonrpc: '2.0',
      id: 1,
      method: 'initialize',
      params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 't' } },
    })

    // Unspecified document IDs and traversal attempts must be refused with no-document.
    for (const badDoc of ['secret-sibling.koma', 'a/secret-sibling.koma', '../a/first.koma']) {
      const res = (await handle({
        jsonrpc: '2.0',
        id: 2,
        method: 'tools/call',
        params: { name: 'koma_get_document', arguments: { document: badDoc } },
      })) as { result: { isError: boolean; structuredContent: { reason: string } } }
      expect(res.result.isError).toBe(true)
      expect(res.result.structuredContent.reason).toBe('no-document')
    }
    expect(session.readPaths.every((p) => p === 'a/first.koma')).toBe(true)

    // Out-of-range and invalid page numbers must be refused with usage.
    for (const badPages of [[0], [-1], [4], [1, 99], [1.5], []]) {
      const res = (await handle({
        jsonrpc: '2.0',
        id: 3,
        method: 'tools/call',
        params: { name: 'koma_get_pages', arguments: { pages: badPages } },
      })) as { result: { isError: boolean; structuredContent: { reason: string } } }
      expect(res.result.isError).toBe(true)
      expect(res.result.structuredContent.reason).toBe('usage')
    }

    // Disallowed write tools must be refused with not-allowed.
    for (const writeTool of ['koma_apply_edit', 'koma_propose_edit', 'koma_set_selection']) {
      const res = (await handle({
        jsonrpc: '2.0',
        id: 4,
        method: 'tools/call',
        params: { name: writeTool, arguments: {} },
      })) as { result: { isError: boolean; structuredContent: { reason: string } } }
      expect(res.result.isError).toBe(true)
      expect(res.result.structuredContent.reason).toBe('not-allowed')
    }
    expect(session.writePaths).toEqual([])
  })

  it('MCP-010: enforces 120 calls/min rate limit with retryAfter and 2 MB includeSource limit', async () => {
    let clock = 1_000_000
    const hugeDeck = `[title: Huge]\n[box: ${'x'.repeat(2 * 1024 * 1024 + 64)}]\n`
    const session = memoryEnv({
      'small.koma': SYNTHETIC_DECK,
      'huge.koma': hugeDeck,
    })
    const handle = createMcpHandler(session.e, ['small.koma', 'huge.koma'], {
      now: () => clock,
    })
    await handle({
      jsonrpc: '2.0',
      id: 1,
      method: 'initialize',
      params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 't' } },
    })

    // 2 MB includeSource limit on huge.koma
    const overSize = (await handle({
      jsonrpc: '2.0',
      id: 2,
      method: 'tools/call',
      params: {
        name: 'koma_get_document',
        arguments: { document: 'huge.koma', includeSource: true },
      },
    })) as { result: { isError: boolean; structuredContent: { reason: string } } }
    expect(overSize.result.isError).toBe(true)
    expect(overSize.result.structuredContent.reason).toBe('limit')

    // Without includeSource, huge.koma metadata still succeeds.
    const metaOnly = (await handle({
      jsonrpc: '2.0',
      id: 3,
      method: 'tools/call',
      params: { name: 'koma_get_document', arguments: { document: 'huge.koma' } },
    })) as { result: { isError?: boolean; structuredContent: { pageCount: number } } }
    expect(metaOnly.result.isError).toBeUndefined()
    expect(metaOnly.result.structuredContent.pageCount).toBe(1)

    // Already made 2 tool calls; make 118 more to reach 120 in the 60s window.
    for (let i = 0; i < 118; i += 1) {
      const ok = (await handle({
        jsonrpc: '2.0',
        id: 10 + i,
        method: 'tools/call',
        params: { name: 'koma_list_documents', arguments: {} },
      })) as { result: { isError?: boolean } }
      expect(ok.result.isError).toBeUndefined()
    }

    // 121st call in the same window must fail with limit + retryAfter.
    clock += 10_000
    const limited = (await handle({
      jsonrpc: '2.0',
      id: 200,
      method: 'tools/call',
      params: { name: 'koma_list_documents', arguments: {} },
    })) as {
      result: { isError: boolean; structuredContent: { reason: string; retryAfter: number } }
    }
    expect(limited.result.isError).toBe(true)
    expect(limited.result.structuredContent.reason).toBe('limit')
    expect(limited.result.structuredContent.retryAfter).toBe(50)

    // After the 60s window elapses, calls succeed again.
    clock += 50_000
    const recovered = (await handle({
      jsonrpc: '2.0',
      id: 201,
      method: 'tools/call',
      params: { name: 'koma_list_documents', arguments: {} },
    })) as { result: { isError?: boolean } }
    expect(recovered.result.isError).toBeUndefined()
  })

  it('MCP-001, MCP-004: handles duplicate basenames, requires document when multiple files are open, and recovers from malformed JSON lines', async () => {
    const messages = [
      '{not-json',
      JSON.stringify({
        jsonrpc: '2.0',
        id: 0,
        method: 'tools/list',
      }),
      JSON.stringify({
        jsonrpc: '2.0',
        id: 1,
        method: 'initialize',
        params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 't' } },
      }),
      JSON.stringify({
        jsonrpc: '2.0',
        id: 2,
        method: 'tools/call',
        params: { name: 'koma_list_documents', arguments: {} },
      }),
      JSON.stringify({
        jsonrpc: '2.0',
        id: 3,
        method: 'tools/call',
        params: { name: 'koma_get_document', arguments: {} },
      }),
      JSON.stringify({
        jsonrpc: '2.0',
        id: 4,
        method: 'tools/call',
        params: {
          name: 'koma_get_document',
          arguments: { document: 'deck.koma#2', includeSource: true },
        },
      }),
    ]
    const secondDeck = '===\ntitle: Second Deck\n===\n[title: Only Page]\n'
    const session = memoryEnv(
      {
        'dir1/deck.koma': SYNTHETIC_DECK,
        'dir2/deck.koma': secondDeck,
      },
      messages,
    )
    expect(await run(['mcp', 'dir1/deck.koma', 'dir2/deck.koma'], session.e)).toBe(0)
    const responses = session
      .out()
      .trim()
      .split('\n')
      .map((line) => JSON.parse(line))
    expect(responses[0].error.code).toBe(-32700)
    expect(responses[1].error.code).toBe(-32002)
    expect(
      responses[3].result.structuredContent.documents.map((d: { document: string }) => d.document),
    ).toEqual(['deck.koma', 'deck.koma#2'])
    expect(responses[4].result.isError).toBe(true)
    expect(responses[4].result.structuredContent.reason).toBe('usage')
    expect(responses[5].result.isError).toBeUndefined()
    expect(responses[5].result.structuredContent.source).toBe(secondDeck)
  })
  it('MCP-004, LANG-048: gives each page’s memos with their place, text and lines', async () => {
    const deck =
      '[title: Fictional results]\n\n::: x=64% y=-10% w=28%\nCheck the axis units\n:::\n\n+++\n\n[title: Plain page]\n'
    const session = memoryEnv({ 'memo.koma': deck })
    const handle = createMcpHandler(session.e, ['memo.koma'])
    await handle({
      jsonrpc: '2.0',
      id: 1,
      method: 'initialize',
      params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 't' } },
    })
    const call = async (name: string, args: Record<string, unknown>) =>
      (
        (await handle({
          jsonrpc: '2.0',
          id: 2,
          method: 'tools/call',
          params: { name, arguments: args },
        })) as { result: { structuredContent: { pages: Record<string, unknown>[] } } }
      ).result.structuredContent
    const memo = {
      x: 64,
      y: -10,
      w: 28,
      collapsed: false,
      text: 'Check the axis units',
      startLine: 3,
      endLine: 5,
    }
    const document = await call('koma_get_document', {})
    expect(document.pages[0]?.memos).toEqual([memo])
    expect(document.pages[1]).not.toHaveProperty('memos')
    const pages = await call('koma_get_pages', { pages: [1, 2] })
    expect(pages.pages[0]?.memos).toEqual([memo])
    expect(pages.pages[1]).not.toHaveProperty('memos')
  })
})
