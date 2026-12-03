// koma lsp (CLI-018): a Language Server over the base protocol, in process, on fictional decks.
import { describe, expect, it } from 'vitest'
import { applyChanges, formatKoma } from '../../../core/lang/format'
import { run } from '../../koma'
import { env } from '../../koma.test-util'
import { frame, frameReader } from './framing'
import { lineIndex } from './positions'

// biome-ignore lint/suspicious/noExplicitAny: replies are JSON read back and checked by expect
type Reply = Record<string, any>

const EN_URI = 'file:///fictional/tide-pools.koma'
const JA_URI = 'file:///fictional/shiokaze.koma'

/** An English deck: a reserved delimiter text, an unknown setting, a tag to hover. */
const EN = [
  '===',
  'title: Tide pools',
  'colour: blue',
  '===',
  '',
  '+++',
  '',
  '---',
  'layout: content',
  '---',
  '',
  '[title  : Why tide pools 🌊]',
  '[box #note x=60% y=70% w=30%:',
  '  Check the 🦀 count',
  ']',
  '',
  '+++ later 🦀',
  '',
  '[title: Thanks]',
  '',
].join('\n')

/** A Japanese deck with CRLF line breaks and a byte order mark, as some editors hold one. */
const JA = `\uFEFF${[
  '===',
  'title: 潮風の記録',
  'lang: ja',
  '===',
  '',
  '+++',
  '',
  '[title: 𠮷野の浜で 😀]',
  '[main:',
  '- 貝殻を数える',
  ']',
  '',
  '+++ 次の頁 😀',
  '',
  '[ti',
  '',
].join('\r\n')}`

/** Every message is sent, its bytes cut into pieces that split characters and headers. */
async function session(
  messages: Reply[],
  piece = 7,
  setUp?: (e: ReturnType<typeof env>['e']) => void,
) {
  const bytes = new TextEncoder().encode(messages.map(frame).join(''))
  const t = env()
  setUp?.(t.e)
  t.e.stdin = (async function* () {
    for (let at = 0; at < bytes.length; at += piece) yield bytes.slice(at, at + piece)
  })()
  const code = await run(['lsp', '--stdio'], t.e)
  const read = frameReader()
  const out = read(new TextEncoder().encode(t.out())).map((framed) => {
    if (!('body' in framed)) throw new Error(framed.problem)
    return JSON.parse(framed.body) as Reply
  })
  return { code, out, err: t.err(), reply: (id: number) => out.find((m) => m.id === id) }
}

const request = (id: number, method: string, params: unknown = {}) => ({
  jsonrpc: '2.0',
  id,
  method,
  params,
})
const notify = (method: string, params: unknown = {}) => ({ jsonrpc: '2.0', method, params })
const open = (uri: string, text: string, version = 1) =>
  notify('textDocument/didOpen', { textDocument: { uri, languageId: 'koma', version, text } })
const START = [request(1, 'initialize', { capabilities: {} }), notify('initialized')]
const END = [request(99, 'shutdown'), notify('exit')]

/** The UTF-16 length of a string, as editors count characters. */
const units = (text: string) => text.length

describe('koma lsp (CLI-018)', () => {
  it('CLI-018: initialize names the server, UTF-16 positions and each feature; shutdown then exit is 0', async () => {
    const { code, reply } = await session([...START, ...END])
    expect(code).toBe(0)
    expect(reply(1)?.result).toMatchObject({
      serverInfo: { name: 'koma' },
      capabilities: {
        positionEncoding: 'utf-16',
        textDocumentSync: { openClose: true, change: 1 },
        documentFormattingProvider: true,
        documentSymbolProvider: true,
        hoverProvider: true,
        completionProvider: { triggerCharacters: ['['] },
      },
    })
    expect(reply(99)).toMatchObject({ result: null })
  })

  it('CLI-018: koma lsp takes no file and only --stdio; --help says how it is used', async () => {
    for (const args of [
      ['lsp', 'a.koma'],
      ['lsp', '--write'],
      ['lint', 'a.koma', '--stdio'],
    ]) {
      const t = env({ 'a.koma': EN })
      expect(await run(args, t.e), args.join(' ')).toBe(2)
      expect(t.out()).toBe('')
    }
    const help = env()
    expect(await run(['lsp', '--help'], help.e)).toBe(0)
    expect(help.out()).toMatch(/^Usage: koma lsp \[--stdio\]/)
  })

  it('CLI-018: requests before initialize are refused, exit without shutdown is 1, unknown methods are said', async () => {
    const early = await session([request(1, 'textDocument/hover', {}), notify('exit')])
    expect(early.reply(1)?.error?.code).toBe(-32002)
    expect(early.code).toBe(1)
    const unknown = await session([...START, request(2, 'workspace/symbol', {}), ...END])
    expect(unknown.reply(2)?.error?.code).toBe(-32601)
    const broken = await session([...START, ...END].slice(0, 1).concat())
    expect(broken.code).toBe(1)
  })

  it('CLI-018: a body that is not JSON is a parse error, and the session goes on', async () => {
    const t = env()
    const good = [...START, ...END].map(frame).join('')
    t.e.stdin = (async function* () {
      yield 'Content-Length: 5\r\n\r\n{oops'
      yield good
    })()
    expect(await run(['lsp'], t.e)).toBe(0)
    expect(t.out()).toContain('"code":-32700')
    expect(t.out()).toContain('"name":"koma"')
  })

  it('CLI-018: diagnostics are what koma lint finds, at UTF-16 positions, on open and on change', async () => {
    const { out } = await session([
      ...START,
      open(EN_URI, EN),
      notify('textDocument/didChange', {
        textDocument: { uri: EN_URI, version: 2 },
        contentChanges: [{ text: EN.replace('colour: blue\n', '') }],
      }),
      notify('textDocument/didClose', { textDocument: { uri: EN_URI } }),
      ...END,
    ])
    const published = out.filter((m) => m.method === 'textDocument/publishDiagnostics')
    expect(published.map((m) => m.params.version)).toEqual([1, 2, undefined])
    const first = published[0]?.params.diagnostics as Reply[]
    const unknown = first.find((d) => d.code === 'unknown-setting')
    expect(unknown).toMatchObject({
      source: 'koma',
      severity: 2,
      range: { start: { line: 2, character: 0 }, end: { line: 2, character: 12 } },
    })
    const reserved = first.find((d) => d.code === 'delimiter-text-reserved')
    expect(reserved?.range).toEqual({
      start: { line: 16, character: 0 },
      end: { line: 16, character: units('+++ later 🦀') },
    })
    expect(published[1]?.params.diagnostics.some((d: Reply) => d.code === 'unknown-setting')).toBe(
      false,
    )
    expect(published[2]?.params.diagnostics).toEqual([])
  })

  it('CLI-018: when the files beside a document cannot be read, its source is still checked', async () => {
    const { code, out, err } = await session([...START, open(EN_URI, EN), ...END], 64, (e) => {
      e.readStyles = async () => {
        throw new Error('the folder went away')
      }
    })
    expect(code).toBe(0)
    expect(err).toContain('the folder went away')
    const published = out.find((m) => m.method === 'textDocument/publishDiagnostics')
    expect(published?.params.diagnostics.some((d: Reply) => d.code === 'unknown-setting')).toBe(
      true,
    )
  })

  it('CLI-018: a Japanese deck with CRLF and a byte order mark keeps its UTF-16 lines and characters', async () => {
    const { out, reply } = await session([
      ...START,
      open(JA_URI, JA),
      request(2, 'textDocument/documentSymbol', { textDocument: { uri: JA_URI } }),
      request(3, 'textDocument/hover', {
        textDocument: { uri: JA_URI },
        position: { line: 12, character: units('+++ 次の頁 ') + 1 },
      }),
      ...END,
    ])
    const diagnostics = out.find((m) => m.method === 'textDocument/publishDiagnostics')?.params
      .diagnostics as Reply[]
    expect(diagnostics.find((d) => d.code === 'delimiter-text-reserved')?.range).toEqual({
      start: { line: 12, character: 0 },
      end: { line: 12, character: units('+++ 次の頁 😀') },
    })
    // The byte order mark is the first character of line 0 to the editor.
    const symbols = reply(2)?.result as Reply[]
    expect(symbols[0]).toMatchObject({
      name: 'Document settings',
      range: { start: { line: 0, character: 1 } },
    })
    const page = symbols.find((s) => s.name.startsWith('Page 1'))
    expect(page?.name).toBe('Page 1: 𠮷野の浜で 😀')
    const title = (page?.children as Reply[] | undefined)?.find((s) => s.name === 'title')
    expect(title).toMatchObject({
      detail: '𠮷野の浜で 😀',
      range: {
        start: { line: 7, character: 0 },
        end: { line: 7, character: units('[title: 𠮷野の浜で 😀]') },
      },
    })
    expect(reply(3)?.result.contents.value).toContain('`delimiter-text-reserved`')
    expect(reply(3)?.result.contents.value).toContain('Page 2 of 2')
  })

  it('CLI-018: formatting edits give koma format --write’s text, for LF and for CRLF with a byte order mark', async () => {
    for (const [uri, text] of [
      [EN_URI, EN],
      [JA_URI, JA.replace('- 貝殻を数える', '-   貝殻を数える')],
    ] as const) {
      const { reply } = await session([
        ...START,
        open(uri, text),
        request(2, 'textDocument/formatting', {
          textDocument: { uri },
          options: { tabSize: 2, insertSpaces: true },
        }),
        ...END,
      ])
      const edits = reply(2)?.result as { range: Reply; newText: string }[]
      expect(edits.length).toBeGreaterThan(0)
      const index = lineIndex(text)
      const changes = edits.map((e) => ({
        from: index.offset(e.range.start as Reply['start']),
        to: index.offset(e.range.end as Reply['end']),
        insert: e.newText,
      }))
      changes.forEach((change, k) => {
        if (k > 0) expect(change.from).toBeGreaterThanOrEqual(changes[k - 1]?.to ?? 0)
      })
      const body = text.replace(/^\uFEFF/, '')
      const expected =
        text.slice(0, text.length - body.length) + applyChanges(body, formatKoma(body).changes)
      expect(applyChanges(text, changes)).toBe(expected)
    }
  })

  it('CLI-018: the outline lists settings, pages with their titles and layouts, and elements by tag', async () => {
    const { reply } = await session([
      ...START,
      open(EN_URI, EN),
      request(2, 'textDocument/documentSymbol', { textDocument: { uri: EN_URI } }),
      ...END,
    ])
    const symbols = reply(2)?.result as Reply[]
    expect(symbols.map((s) => s.name)).toEqual([
      'Document settings',
      'Page 1: Why tide pools 🌊',
      'Page 2: Thanks',
    ])
    expect(symbols[0]?.children.map((s: Reply) => [s.name, s.detail])).toEqual([
      ['title', 'Tide pools'],
      ['colour', 'blue'],
    ])
    const page = symbols[1] as Reply
    expect(page.detail).toBe('content')
    expect(page.children.map((s: Reply) => s.name)).toEqual(['Page settings', 'title', 'box #note'])
    const box = page.children[2] as Reply
    expect(box).toMatchObject({
      detail: 'Check the 🦀 count',
      selectionRange: { start: { line: 12 } },
    })
    // Every selection lies inside its symbol's range, as clients require.
    const within = (s: Reply): boolean =>
      (s.selectionRange.start.line > s.range.start.line ||
        (s.selectionRange.start.line === s.range.start.line &&
          s.selectionRange.start.character >= s.range.start.character)) &&
      (s.children ?? []).every(within)
    expect(symbols.every(within)).toBe(true)
  })

  it('CLI-018: completion offers tags after [, setting keys and layout and theme values', async () => {
    const tagged = await session([
      ...START,
      open(JA_URI, JA),
      request(2, 'textDocument/completion', {
        textDocument: { uri: JA_URI },
        position: { line: 14, character: 3 },
      }),
      ...END,
    ])
    const tags = tagged.reply(2)?.result.items as Reply[]
    const title = tags.find((i) => i.label === 'title')
    expect(title).toMatchObject({
      detail: 'slot',
      textEdit: {
        range: { start: { line: 14, character: 1 }, end: { line: 14, character: 3 } },
        newText: 'title: ',
      },
    })
    expect(tags.map((i) => i.label)).toEqual(expect.arrayContaining(['box', 'main', 'figure']))

    const settingsDeck = EN.replace('layout: content', 'layout: co\nsi')
    const settings = await session([
      ...START,
      open(EN_URI, settingsDeck),
      request(2, 'textDocument/completion', {
        textDocument: { uri: EN_URI },
        position: { line: 8, character: 10 },
      }),
      request(3, 'textDocument/completion', {
        textDocument: { uri: EN_URI },
        position: { line: 9, character: 2 },
      }),
      request(4, 'textDocument/completion', {
        textDocument: { uri: EN_URI },
        position: { line: 1, character: 2 },
      }),
      ...END,
    ])
    const layouts = (settings.reply(2)?.result.items as Reply[] | undefined)?.map((i) => i.label)
    expect(layouts).toEqual(expect.arrayContaining(['content', 'cover']))
    const pageKeys = (settings.reply(3)?.result.items as Reply[] | undefined)?.map((i) => i.label)
    expect(pageKeys).toContain('skip')
    expect(pageKeys).not.toContain('layout')
    const deckKeys = (settings.reply(4)?.result.items as Reply[] | undefined)?.map((i) => i.label)
    expect(deckKeys).toContain('size')
    expect(deckKeys).not.toContain('skip')
  })

  it('CLI-018: hover says what a tag is and the attributes written on it', async () => {
    const { reply } = await session([
      ...START,
      open(EN_URI, EN),
      request(2, 'textDocument/hover', {
        textDocument: { uri: EN_URI },
        position: { line: 12, character: 2 },
      }),
      request(3, 'textDocument/hover', {
        textDocument: { uri: EN_URI },
        position: { line: 13, character: 4 },
      }),
      ...END,
    ])
    const value = reply(2)?.result.contents.value as string
    expect(value).toContain('`box`: built-in element')
    expect(value).toContain('id `note`')
    expect(value).toContain('`x` = `60%` (percentage)')
    expect(reply(3)?.result).toBeNull()
  })
})
