import { randomBytes } from 'node:crypto'
import * as vscode from 'vscode'
import { releaseResources } from './preview-resources'

export function registerPreview(context: vscode.ExtensionContext) {
  const runtime = vscode.Uri.joinPath(context.extensionUri, 'dist', 'preview')
  const panels = new Map<string, vscode.WebviewPanel>()
  context.subscriptions.push(
    vscode.commands.registerCommand('koma.openPreview', () => {
      const document = vscode.window.activeTextEditor?.document
      if (!document || !vscode.workspace.isTrusted || document.languageId !== 'koma') return
      if (document.uri.scheme !== 'file' && document.uri.scheme !== 'untitled') return
      const key = document.uri.toString()
      const existing = panels.get(key)
      if (existing) {
        existing.reveal(vscode.ViewColumn.Beside, true)
        return
      }
      const panel = vscode.window.createWebviewPanel(
        'koma.preview',
        'Koma Slide Preview',
        { viewColumn: vscode.ViewColumn.Beside, preserveFocus: true },
        { enableScripts: true, localResourceRoots: [runtime] },
      )
      panels.set(key, panel)
      const send = async () => {
        const mine = ++revision
        if (closed || !ready || !vscode.workspace.isTrusted || document.isClosed) return
        const { version, uri } = document
        const text = document.getText()
        const inputs = await releaseResources(
          text,
          uri.scheme === 'file' ? uri.fsPath : undefined,
        ).catch(() => ({ images: [], problem: 'Local resources could not be read.' }))
        if (
          closed ||
          mine !== revision ||
          version !== document.version ||
          !vscode.workspace.isTrusted
        )
          return
        await panel.webview.postMessage({ kind: 'snapshot', revision: mine, text, ...inputs })
      }
      let revision = 0
      let ready = false
      let closed = false
      let timer: ReturnType<typeof setTimeout> | undefined
      const redraw = () => {
        if (timer) clearTimeout(timer)
        timer = setTimeout(() => void send(), 120)
      }
      const handlers = [
        panel.webview.onDidReceiveMessage((message: unknown) => {
          if (
            message &&
            typeof message === 'object' &&
            'kind' in message &&
            message.kind === 'ready'
          ) {
            ready = true
            void send()
          }
        }),
        vscode.workspace.onDidChangeTextDocument((event) => {
          if (event.document === document) redraw()
        }),
        vscode.workspace.onDidSaveTextDocument((saved) => {
          if (saved === document || (document.uri.scheme === 'file' && saved.uri.scheme === 'file'))
            redraw()
        }),
        vscode.workspace.onDidCloseTextDocument((closedDocument) => {
          if (closedDocument === document) panel.dispose()
        }),
        panel.onDidChangeViewState(() => {
          if (panel.visible) redraw()
        }),
      ]
      panel.onDidDispose(() => {
        closed = true
        if (timer) clearTimeout(timer)
        for (const handler of handlers) handler.dispose()
        panels.delete(key)
      })
      const url = (...paths: string[]) =>
        panel.webview.asWebviewUri(vscode.Uri.joinPath(runtime, ...paths))
      const nonce = randomBytes(24).toString('base64')
      const origin = panel.webview.cspSource
      panel.webview.html = `<!doctype html><html lang="en"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src ${origin} data:; font-src ${origin} data:; style-src ${origin} 'unsafe-inline'; script-src 'nonce-${nonce}'; connect-src 'none';"><meta name="koma-text-font-root" content="${url('fonts', 'cjk')}"><link rel="stylesheet" href="${url('preview.css')}"></head><body>
      <nav aria-label="Slide navigation"><button id="previous" type="button" aria-label="Previous slide">‹</button><output id="position" aria-live="polite"></output><button id="next" type="button" aria-label="Next slide">›</button></nav>
      <p id="preview-status" role="status"></p><main id="preview" aria-label="Slide preview"></main>
      <script type="module" nonce="${nonce}" src="${url('preview.js')}"></script></body></html>`
      context.subscriptions.push(panel)
    }),
  )
}
