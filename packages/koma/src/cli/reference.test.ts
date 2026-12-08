// The Koma writing reference over MCP: instructions, resources and koma_get_reference (MCP-001, MCP-004, MCP-011, AGT-001).
import { describe, expect, it } from 'vitest'
import quick from '../../llms.txt?raw'
import full from '../../llms-full.txt?raw'
import { run } from './koma'
import { memoryEnv, SYNTHETIC_DECK } from './mcp.test-util'
import {
  FULL_REFERENCE_URI,
  mcpInstructions,
  QUICK_REFERENCE_URI,
  referenceResourceReply,
  referenceText,
  referenceToolResult,
} from './reference'

const init = JSON.stringify({
  jsonrpc: '2.0',
  id: 1,
  method: 'initialize',
  params: {
    protocolVersion: '2025-06-18',
    capabilities: {},
    clientInfo: { name: 't', version: '1' },
  },
})
const initialized = JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' })

async function session(requests: object[]) {
  const env = memoryEnv({ '/virtual/alpha.koma': SYNTHETIC_DECK }, [
    init,
    initialized,
    ...requests.map((r) => JSON.stringify(r)),
  ])
  expect(await run(['mcp', '/virtual/alpha.koma'], env.e)).toBe(0)
  return env
    .out()
    .trim()
    .split('\n')
    .map((line) => JSON.parse(line))
}

describe('MCP-001, MCP-004, MCP-011, AGT-001: the Koma writing reference', () => {
  it('MCP-011, AGT-001: initialize tells the client what Koma is and where its reference is', async () => {
    const [reply] = await session([])
    expect(reply.result.capabilities.resources).toEqual({ listChanged: false })
    const instructions = reply.result.instructions as string
    expect(instructions).toContain('not Markdown slides, Marp or reveal.js')
    expect(instructions).toContain('+++')
    expect(instructions).toContain('koma_get_reference')
    expect(instructions).toContain(FULL_REFERENCE_URI)
    expect(instructions).toContain('koma check')
    expect(instructions).not.toContain('koma_propose_edit')
    expect(mcpInstructions('app')).toContain('koma_propose_edit')
  })

  it('MCP-004, MCP-011: lists and reads the quick and full references as resources', async () => {
    const [, listed, quickRead, fullRead, unknown] = await session([
      { jsonrpc: '2.0', id: 2, method: 'resources/list' },
      { jsonrpc: '2.0', id: 3, method: 'resources/read', params: { uri: QUICK_REFERENCE_URI } },
      { jsonrpc: '2.0', id: 4, method: 'resources/read', params: { uri: FULL_REFERENCE_URI } },
      { jsonrpc: '2.0', id: 5, method: 'resources/read', params: { uri: 'koma://reference/none' } },
    ])
    expect(listed.result.resources.map((r: { uri: string }) => r.uri)).toEqual([
      QUICK_REFERENCE_URI,
      FULL_REFERENCE_URI,
    ])
    expect(quickRead.result.contents).toEqual([
      { uri: QUICK_REFERENCE_URI, mimeType: 'text/markdown', text: quick },
    ])
    expect(fullRead.result.contents[0].text).toBe(full)
    expect(unknown.error).toEqual({
      code: -32602,
      message: 'Unknown resource: koma://reference/none',
    })
    expect(referenceResourceReply('resources/templates/list', {})).toEqual({
      result: { resourceTemplates: [] },
    })
    expect(referenceResourceReply('tools/list', {})).toBeUndefined()
  })

  it('MCP-004, MCP-011: koma_get_reference answers quick, full and a topic over koma mcp', async () => {
    const [, listed, called] = await session([
      { jsonrpc: '2.0', id: 2, method: 'tools/list' },
      {
        jsonrpc: '2.0',
        id: 3,
        method: 'tools/call',
        params: { name: 'koma_get_reference', arguments: { topic: 'math' } },
      },
    ])
    const tool = listed.result.tools.find((t: { name: string }) => t.name === 'koma_get_reference')
    expect(tool.annotations.readOnlyHint).toBe(true)
    const text = called.result.content[0].text as string
    expect(text.startsWith('## Math')).toBe(true)
    expect(text).not.toContain('## Figures and pictures')
    expect(referenceToolResult({}).content[0]?.text).toBe(quick)
    expect(referenceToolResult({ scope: 'full' }).content[0]?.text).toBe(full)
  })

  it('MCP-004: a topic section keeps its subsections, and a missing topic lists the headings', () => {
    const structure = referenceText({ topic: 'Document structure' })
    expect(structure.matched).toBe(true)
    expect(structure.text).toContain('### Document settings')
    expect(structure.text).toContain('### Page settings')
    expect(structure.text).not.toContain('## Elements')

    const missing = referenceText({ topic: 'zzqx-not-a-topic' })
    expect(missing.matched).toBe(false)
    expect(missing.text).toContain('No section mentions "zzqx-not-a-topic"')
    expect(missing.text).toContain('- Speaker notes')
  })
})
