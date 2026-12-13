/**
 * Serves the built preview Webview outside VS Code, with its real document, a stand-in for
 * `acquireVsCodeApi` and VS Code Dark Modern theme variables, for browser checks and the README
 * screencast. Messages the Webview sends are collected in `window.sent`.
 */
import { readFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import { createRequire } from 'node:module'
import { extname, resolve, sep } from 'node:path'
import { loadSource } from './load-source.mjs'

const runtime = resolve(import.meta.dirname, '../dist/preview')
const TYPES = { '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2', '.json': 'application/json', '.txt': 'text/plain' }

export const DARK_MODERN = {
  '--vscode-font-family': '-apple-system, BlinkMacSystemFont, sans-serif',
  '--vscode-font-size': '13px',
  '--vscode-foreground': '#cccccc',
  '--vscode-descriptionForeground': '#9d9d9d',
  '--vscode-editor-background': '#1f1f1f',
  '--vscode-panel-border': '#2b2b2b',
  '--vscode-toolbar-hoverBackground': 'rgba(90, 93, 94, 0.31)',
  '--vscode-toolbar-activeBackground': 'rgba(99, 102, 103, 0.31)',
  '--vscode-focusBorder': '#0078d4',
  '--vscode-menu-background': '#1f1f1f',
  '--vscode-menu-foreground': '#cccccc',
  '--vscode-menu-border': '#454545',
  '--vscode-menu-selectionBackground': '#0078d4',
  '--vscode-menu-selectionForeground': '#ffffff',
  '--vscode-widget-shadow': 'rgba(0, 0, 0, 0.36)',
  '--vscode-input-background': '#313131',
  '--vscode-input-foreground': '#cccccc',
  '--vscode-input-border': '#3c3c3c',
}

export function playwright() {
  const require = createRequire(import.meta.url)
  return require(
    require.resolve('playwright', { paths: [process.env.KOMA_LANGUAGE_CHECKOUT ?? import.meta.dirname] }),
  )
}

export async function startHarness() {
  const { previewHtml } = await loadSource('preview-html')
  const server = createServer(async (request, response) => {
    const url = new URL(request.url ?? '/', 'http://127.0.0.1')
    if (url.pathname === '/') {
      const origin = `http://127.0.0.1:${server.address().port}`
      const style = Object.entries(DARK_MODERN).map(([name, value]) => `${name}: ${value}`).join('; ')
      // VS Code adds its default Webview styles and a theme class; exports must not keep them.
      const html = previewHtml({ origin, nonce: 'harness', url: (...paths) => `${origin}/runtime/${paths.join('/')}` })
        .replace('<html lang="en">', `<html lang="en" style="${style}">`)
        .replace('<head>', '<head><style id="_defaultStyles">body { padding: 0 20px; } img { max-width: 100%; }</style>')
        .replace('<body data-koma-preview>', '<body class="vscode-dark" data-koma-preview><script nonce="harness">window.sent = []; window.acquireVsCodeApi = () => ({ postMessage: (message) => window.sent.push(message) })</script>')
      response.writeHead(200, { 'content-type': 'text/html' }).end(html)
      return
    }
    const file = resolve(runtime, `.${decodeURIComponent(url.pathname.replace(/^\/runtime/, ''))}`)
    if (!url.pathname.startsWith('/runtime/') || !file.startsWith(runtime + sep)) {
      response.writeHead(404).end()
      return
    }
    try {
      const body = await readFile(file)
      response.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream' }).end(body)
    } catch {
      response.writeHead(404).end()
    }
  })
  await new Promise((done) => server.listen(0, '127.0.0.1', done))
  return {
    origin: `http://127.0.0.1:${server.address().port}/`,
    close: () => new Promise((done) => server.close(done)),
  }
}
