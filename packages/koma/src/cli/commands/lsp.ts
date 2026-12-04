/**
 * `koma lsp` (CLI-018): a Language Server over standard input and output, for editors other than
 * the VS Code extension. It reads the text the editor holds and writes nothing to disk.
 */
import { type Env, Failure } from './common'
import { frame, frameReader } from './lsp/framing'
import { createLspServer } from './lsp/server'

/** Serves one editor until `exit`, or until its input ends (1 unless it asked to shut down). */
export async function lsp(env: Env): Promise<number> {
  if (!env.stdin) throw new Failure('internal', 'koma lsp: standard input is not available')
  const server = createLspServer(env, (message) => env.stdout(frame(message)))
  const read = frameReader()
  const encoder = new TextEncoder()
  for await (const chunk of env.stdin) {
    for (const framed of read(typeof chunk === 'string' ? encoder.encode(chunk) : chunk)) {
      if ('problem' in framed) {
        env.stderr(`koma lsp: ${framed.problem}\n`)
        continue
      }
      let message: unknown
      try {
        message = JSON.parse(framed.body)
      } catch {
        env.stdout(
          frame({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } }),
        )
        continue
      }
      await server.handle(message)
      if (server.exitCode !== undefined) return server.exitCode
    }
  }
  return server.shutDown ? 0 : 1
}
