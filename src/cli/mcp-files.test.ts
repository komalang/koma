// koma mcp reads only pinned deck files and says nothing of the paths it refuses (MCP-011, MCP-012).
import {
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  realpathSync,
  renameSync,
  rmSync,
  symlinkSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import { shareKomaDoc } from '../io/public/komadoc-share'
import { createMcpHandler, pinReadOnlyFile } from './commands/mcp'
import { run } from './koma'
import { sha } from './koma.test-util'
import { memoryEnv, SYNTHETIC_DECK } from './mcp.test-util'

describe('MCP-001, MCP-004, MCP-010, MCP-011, AGT-001: read-only stdio koma mcp', () => {
  it('MCP-011: pins regular files on disk and refuses symlinks, parent symlinks, non-deck extensions, directories, file replacement, and parent swaps without leaking host paths or OS errors', async () => {
    const root = realpathSync(mkdtempSync(join(tmpdir(), 'koma-mcp-boundary-')))
    try {
      const subDir = join(root, 'deck-dir')
      const nestedDir = join(subDir, 'nested')
      const otherDir = join(root, 'other-dir')
      const linkDir = join(root, 'link-dir')
      mkdirSync(subDir)
      mkdirSync(nestedDir)
      mkdirSync(otherDir)

      const deckPath = join(subDir, 'deck.koma')
      const nestedDeckPath = join(nestedDir, 'nested.koma')
      const txtPath = join(subDir, 'notes.txt')
      const secretPath = join(root, 'secret.koma')
      const replacementPath = join(root, 'replacement.koma')
      const linkPath = join(root, 'link.koma')
      const otherDeckPath = join(otherDir, 'deck.koma')

      writeFileSync(deckPath, SYNTHETIC_DECK, 'utf8')
      writeFileSync(nestedDeckPath, SYNTHETIC_DECK, 'utf8')
      writeFileSync(txtPath, '[title: PLAIN_TEXT_NOT_KOMA]\n', 'utf8')
      writeFileSync(secretPath, '[title: SECRET_CONTENT]\n', 'utf8')
      writeFileSync(replacementPath, '[title: REPLACED_CONTENT]\n', 'utf8')
      writeFileSync(otherDeckPath, '[title: SWAPPED_DIR_CONTENT]\n', 'utf8')
      symlinkSync(secretPath, linkPath)
      symlinkSync(subDir, linkDir)

      const diskEnv = (stdinLines: readonly string[] = []) => {
        const base = memoryEnv({}, stdinLines)
        base.e.pinReadOnlyFile = pinReadOnlyFile
        return base
      }

      // Startup refuses a file symlink, parent directory symlinks (direct and nested),
      // non-.koma/.komadoc regular files, and directories with fixed error messages.
      for (const badPath of [
        linkPath,
        join(linkDir, 'deck.koma'),
        join(linkDir, 'nested', 'nested.koma'),
        txtPath,
        subDir,
      ]) {
        const badStart = diskEnv()
        expect(await run(['mcp', badPath], badStart.e)).toBe(2)
        expect(badStart.err()).not.toContain(root)
        expect(badStart.err()).not.toContain('link.koma')
        expect(badStart.err()).not.toContain('link-dir')
        expect(badStart.err()).not.toContain('notes.txt')
        expect(badStart.err()).not.toContain('deck-dir')
        expect(badStart.err()).not.toContain('nested.koma')
        expect(badStart.err()).not.toMatch(/\b(ENOENT|ELOOP|EACCES|EPERM|EISDIR)\b/)
      }

      // Direct pinReadOnlyFile also enforces .koma/.komadoc and rejects parent symlinks.
      expect(() => pinReadOnlyFile(txtPath)).toThrow('Only .koma and .komadoc files can be opened')
      expect(() => pinReadOnlyFile(join(linkDir, 'deck.koma'))).toThrow(
        'Parent path must not contain symbolic links',
      )
      expect(() => pinReadOnlyFile(join(linkDir, 'nested', 'nested.koma'))).toThrow(
        'Parent path must not contain symbolic links',
      )

      // Valid startup on regular file succeeds.
      const session = diskEnv()
      const handle = createMcpHandler(session.e, [deckPath])
      await handle({
        jsonrpc: '2.0',
        id: 1,
        method: 'initialize',
        params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 't' } },
      })

      const assertSafeReadFailure = async (id: number, toolName: string, args: unknown) => {
        const res = (await handle({
          jsonrpc: '2.0',
          id,
          method: 'tools/call',
          params: { name: toolName, arguments: args },
        })) as {
          result: {
            isError: boolean
            structuredContent: { reason: string; message: string }
          }
        }
        expect(res.result.isError).toBe(true)
        expect(res.result.structuredContent.reason).toBe('no-document')
        const raw = JSON.stringify(res.result)
        expect(raw).not.toContain(root)
        expect(raw).not.toContain('SECRET_CONTENT')
        expect(raw).not.toContain('REPLACED_CONTENT')
        expect(raw).not.toContain('SWAPPED_DIR_CONTENT')
        expect(raw).not.toMatch(/\b(ENOENT|ELOOP|EACCES|EPERM|EISDIR)\b/)
        expect(raw).not.toContain('no such file')
      }

      // 1. Replace with symlink to secret file.
      unlinkSync(deckPath)
      symlinkSync(secretPath, deckPath)
      await assertSafeReadFailure(2, 'koma_get_pages', { pages: [1] })
      await assertSafeReadFailure(3, 'koma_get_document', {})
      await assertSafeReadFailure(4, 'koma_list_documents', {})

      // 2. Replace with a different regular file (new inode).
      unlinkSync(deckPath)
      renameSync(replacementPath, deckPath)
      await assertSafeReadFailure(5, 'koma_get_pages', { pages: [1] })

      // 3. Delete the file entirely.
      unlinkSync(deckPath)
      await assertSafeReadFailure(6, 'koma_get_document', {})

      // 4. Swap parent directory with a symlink to another directory containing a same-named file.
      rmSync(subDir, { recursive: true, force: true })
      symlinkSync(otherDir, subDir)
      await assertSafeReadFailure(7, 'koma_get_pages', { pages: [1] })
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })

  it('MCP-011: sanitizes tool read errors when the host reader throws an OS error with an absolute path', async () => {
    const secretHostPath = '/private/host/dir/deck.koma'
    const session = memoryEnv({ [secretHostPath]: SYNTHETIC_DECK })
    const handle = createMcpHandler(session.e, [secretHostPath])
    await handle({
      jsonrpc: '2.0',
      id: 1,
      method: 'initialize',
      params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 't' } },
    })

    session.e.read = () => {
      throw Object.assign(
        new Error(`ENOENT: no such file or directory, open '${secretHostPath}'`),
        { code: 'ENOENT' },
      )
    }

    for (const [id, name, args] of [
      [2, 'koma_list_documents', {}],
      [3, 'koma_get_document', {}],
      [4, 'koma_get_pages', { pages: [1] }],
    ] as const) {
      const res = (await handle({
        jsonrpc: '2.0',
        id,
        method: 'tools/call',
        params: { name, arguments: args },
      })) as {
        result: {
          isError: boolean
          structuredContent: { reason: string; message: string }
        }
      }
      expect(res.result.isError).toBe(true)
      expect(res.result.structuredContent.reason).toBe('no-document')
      const raw = JSON.stringify(res.result)
      expect(raw).not.toContain('/private/host/dir')
      expect(raw).not.toContain('ENOENT')
      expect(raw).not.toContain('no such file')
    }
  })

  it('MCP-011: allows only .koma and .komadoc files and returns fixed error messages without raw input or absolute paths', async () => {
    // Reject non-.koma/.komadoc paths before reading anything.
    const badExtensions = [
      '/private/secret/notes.txt',
      '/private/secret/readme.md',
      '/private/secret/config.json',
      '/private/secret/.env',
      '/private/secret/deck.koma.bak',
      '/private/secret/.koma',
      '/private/secret/.komadoc',
      '/private/secret/deck.koma/',
      '/private/secret/passwd',
    ]
    for (const badPath of badExtensions) {
      const session = memoryEnv({ [badPath]: SYNTHETIC_DECK })
      expect(await run(['mcp', badPath], session.e)).toBe(2)
      expect(session.readPaths).toEqual([])
      const errText = session.err()
      expect(errText).toContain('koma mcp: only .koma and .komadoc files are supported')
      expect(errText).not.toContain('/private/secret')
      expect(errText).not.toContain(badPath)
      expect(errText).not.toContain('notes.txt')
      expect(errText).not.toContain('passwd')
    }

    // Valid synthetic .komadoc package opens and serves read-only metadata.
    const packageBytes = await shareKomaDoc(
      { text: SYNTHETIC_DECK, syntax: 'koma', format: { bom: false, ending: '\n' } },
      [],
    )
    const pkgSession = memoryEnv({ '/virtual/archive/packaged.komadoc': packageBytes }, [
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
    ])
    expect(await run(['mcp', '/virtual/archive/packaged.komadoc'], pkgSession.e)).toBe(0)
    const pkgResponses = pkgSession
      .out()
      .trim()
      .split('\n')
      .map((line) => JSON.parse(line))
    expect(pkgResponses[1].result.structuredContent.documents).toEqual([
      {
        document: 'packaged.komadoc',
        title: 'Synthetic Deck',
        pageCount: 3,
        digest: sha(packageBytes),
        dirty: false,
      },
    ])

    // Startup decode/read errors return fixed messages without raw filenames or paths.
    const corruptPkg = memoryEnv({
      '/private/host/corrupt-sentinel.komadoc': new Uint8Array([1, 2, 3, 4]),
    })
    expect(await run(['mcp', '/private/host/corrupt-sentinel.komadoc'], corruptPkg.e)).toBe(2)
    expect(corruptPkg.err()).toBe('koma mcp: Document is not a valid .komadoc package.\n')

    const badUtf8 = memoryEnv({
      '/private/host/bad-utf8-sentinel.koma': new Uint8Array([0xff, 0xfe, 0xfd]),
    })
    expect(await run(['mcp', '/private/host/bad-utf8-sentinel.koma'], badUtf8.e)).toBe(2)
    expect(badUtf8.err()).toBe('koma mcp: Document is not a valid UTF-8 Koma text source.\n')

    const missingFile = memoryEnv({})
    expect(await run(['mcp', '/private/host/missing-sentinel.koma'], missingFile.e)).toBe(2)
    expect(missingFile.err()).toBe('koma mcp: cannot read document\n')

    // Runtime tool and JSON-RPC errors never echo hostile raw inputs or absolute paths.
    const runtimeSession = memoryEnv({ '/private/host/clean.koma': SYNTHETIC_DECK })
    const handle = createMcpHandler(runtimeSession.e, ['/private/host/clean.koma'])
    await handle({
      jsonrpc: '2.0',
      id: 1,
      method: 'initialize',
      params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 't' } },
    })

    const badDocRes = (await handle({
      jsonrpc: '2.0',
      id: 2,
      method: 'tools/call',
      params: {
        name: 'koma_get_document',
        arguments: { document: '/private/raw/evil-doc-sentinel.koma' },
      },
    })) as { result: { isError: boolean; structuredContent: { reason: string; message: string } } }
    expect(badDocRes.result.isError).toBe(true)
    expect(badDocRes.result.structuredContent).toEqual({
      reason: 'no-document',
      message: 'Document is not open in this server.',
    })
    expect(JSON.stringify(badDocRes)).not.toContain('evil-doc-sentinel')
    expect(JSON.stringify(badDocRes)).not.toContain('/private/raw')

    const badToolRes = (await handle({
      jsonrpc: '2.0',
      id: 3,
      method: 'tools/call',
      params: { name: '/private/raw/evil_write_tool', arguments: {} },
    })) as { result: { isError: boolean; structuredContent: { reason: string; message: string } } }
    expect(badToolRes.result.isError).toBe(true)
    expect(badToolRes.result.structuredContent).toEqual({
      reason: 'not-allowed',
      message: 'Tool is not allowed in read-only CLI mode.',
    })
    expect(JSON.stringify(badToolRes)).not.toContain('evil_write_tool')
    expect(JSON.stringify(badToolRes)).not.toContain('/private/raw')

    const badPageRes = (await handle({
      jsonrpc: '2.0',
      id: 4,
      method: 'tools/call',
      params: { name: 'koma_get_pages', arguments: { pages: ['/private/raw/page-sentinel'] } },
    })) as { result: { isError: boolean; structuredContent: { reason: string; message: string } } }
    expect(badPageRes.result.isError).toBe(true)
    expect(badPageRes.result.structuredContent).toEqual({
      reason: 'usage',
      message: 'Page number is out of range.',
    })
    expect(JSON.stringify(badPageRes)).not.toContain('page-sentinel')
    expect(JSON.stringify(badPageRes)).not.toContain('/private/raw')

    const badMethodRes = (await handle({
      jsonrpc: '2.0',
      id: 5,
      method: '/private/raw/unknown_method_sentinel',
    })) as { error: { code: number; message: string } }
    expect(badMethodRes.error).toEqual({ code: -32601, message: 'Method not found' })
    expect(JSON.stringify(badMethodRes)).not.toContain('unknown_method_sentinel')
    expect(JSON.stringify(badMethodRes)).not.toContain('/private/raw')
  })

  it('AGT-001: MCP server implementation imports no network or HTTP modules', () => {
    const folder = resolve(import.meta.dirname, 'commands/mcp')
    const modules = [
      resolve(import.meta.dirname, 'commands/mcp.ts'),
      ...readdirSync(folder)
        .filter((name) => name.endsWith('.ts'))
        .map((name) => join(folder, name)),
    ]
    const source = modules.map((file) => readFileSync(file, 'utf8')).join('\n')
    expect(source).not.toMatch(/\bnode:(http|https|http2|net|tls|dgram|dns)\b/)
    expect(source).not.toMatch(/\b(local-server|browser)\b/)
    expect(source).not.toMatch(/\bfetch\s*\(/)
  })
})

it('MCP-011, MCP-012: file stdio measures only normalized notes and reuses the local audio cache', async () => {
  const root = mkdtempSync(join(tmpdir(), 'koma-mcp-speech-'))
  const received: string[] = []
  const wav = Buffer.alloc(44 + 8000)
  wav.write('RIFF', 0)
  wav.writeUInt32LE(wav.length - 8, 4)
  wav.write('WAVEfmt ', 8)
  wav.writeUInt32LE(16, 16)
  wav.writeUInt16LE(1, 20)
  wav.writeUInt16LE(1, 22)
  wav.writeUInt32LE(8000, 24)
  wav.writeUInt32LE(16000, 28)
  wav.writeUInt16LE(2, 32)
  wav.writeUInt16LE(16, 34)
  wav.write('data', 36)
  wav.writeUInt32LE(8000, 40)
  const server = createServer((request, response) => {
    const chunks: Buffer[] = []
    request.on('data', (chunk: Buffer) => chunks.push(chunk))
    request.on('end', () => {
      received.push(JSON.parse(Buffer.concat(chunks).toString()).input)
      response.writeHead(request.url === '/v1/audio/speech' ? 200 : 404).end(wav)
    })
  })
  vi.stubEnv('HOME', root)
  try {
    await new Promise<void>((resolve, reject) => {
      server.once('error', reject)
      server.listen(0, '127.0.0.1', resolve)
    })
    const address = server.address()
    if (!address || typeof address === 'string') throw new Error('Expected a loopback port')
    const config = join(root, 'Library', 'Application Support', 'koma')
    mkdirSync(config, { recursive: true })
    writeFileSync(
      join(config, 'speech.json'),
      JSON.stringify({
        provider: 'openai',
        baseUrl: `http://127.0.0.1:${address.port}`,
        model: 'Synthetic Model',
        voice: 'Synthetic Voice',
      }),
    )
    const deck = '[title: Test]\n"""\n**Read this**. [[Silent]]\n"""'
    const messages = [
      { id: 1, method: 'initialize' },
      { id: 2, method: 'tools/list' },
      { id: 3, method: 'tools/call', params: { name: 'koma_measure_speech' } },
      {
        id: 4,
        method: 'tools/call',
        params: { name: 'koma_measure_speech', arguments: { speeds: [1.15] } },
      },
      { id: 5, method: 'tools/call', params: { name: 'koma_speak_page' } },
    ].map((request) => JSON.stringify({ jsonrpc: '2.0', ...request }))
    const session = memoryEnv({ 'deck.koma': deck }, messages)
    expect(await run(['mcp', 'deck.koma'], session.e)).toBe(0)
    const replies = session
      .out()
      .trim()
      .split('\n')
      .map((line) => JSON.parse(line))
    expect(replies[2].result.structuredContent).toMatchObject({
      digest: sha(deck),
      engine: 'openai',
      voice: 'Synthetic Voice',
      totalsBySpeed: { '1.0': { totalSec: 0.5 } },
      pages: [{ page: 1, title: 'Test', skipped: false, noteChars: 10 }],
    })
    expect(replies[3].result.structuredContent.totalsBySpeed).toEqual({
      '1.15': { totalSec: 0.5 / 1.15 },
    })
    expect(replies[4].result.structuredContent.reason).toBe('not-allowed')
    expect(received).toEqual(['Read this.'])
    expect(session.writePaths).toEqual([])
    expect(session.out()).not.toMatch(/Read this|Silent|RIFF|127.0.0.1/)
  } finally {
    vi.unstubAllEnvs()
    if (server.listening) await new Promise<void>((resolve) => server.close(() => resolve()))
    rmSync(root, { recursive: true, force: true })
  }
})
