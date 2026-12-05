import type { ExtensionContext } from 'vscode'
import { LanguageClient, TransportKind } from 'vscode-languageclient/node'

import { registerPreview } from './preview-host'

let client: LanguageClient | undefined

export async function activate(context: ExtensionContext) {
  const server = {
    module: context.asAbsolutePath('dist/server.cjs'),
    transport: TransportKind.stdio,
  }
  client = new LanguageClient('koma', 'Koma', server, {
    documentSelector: [
      { scheme: 'file', language: 'koma' },
      { scheme: 'untitled', language: 'koma' },
    ],
  })
  registerPreview(context)
  await client.start()
}

export async function deactivate() {
  await client?.stop()
}
