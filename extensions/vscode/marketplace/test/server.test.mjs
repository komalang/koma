import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import test from 'node:test'
import { fileURLToPath } from 'node:url'

const server = fileURLToPath(new URL('../dist/server.cjs', import.meta.url))
function frame(message) {
  const json = JSON.stringify({ jsonrpc: '2.0', ...message })
  return `Content-Length: ${Buffer.byteLength(json)}\r\n\r\n${json}`
}

test('CLI-018: the bundled language server starts, offers completions and shuts down over stdio', () => {
  const result = spawnSync(process.execPath, [server], {
    input: [
      { id: 1, method: 'initialize', params: { capabilities: {} } },
      { id: 2, method: 'shutdown' },
      { method: 'exit' },
    ]
      .map(frame)
      .join(''),
    encoding: 'utf8',
    timeout: 10_000,
  })
  assert.ifError(result.error)
  assert.equal(result.status, 0, result.stderr)
  assert.match(result.stdout, /completionProvider/)
})
