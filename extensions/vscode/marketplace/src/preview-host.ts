import { randomBytes } from 'node:crypto'
import { basename, extname, join, relative, sep } from 'node:path'
import * as vscode from 'vscode'
import { shownSlideAt } from './cursor-slide'
import { BROWSER_MISSING_ADVICE, BrowserMissing, pdfBrowser, printPdf } from './export-pdf'
import {
  drawingFor,
  type ExportDrawing,
  type ExportFormat,
  type HostMessage,
  webviewMessage,
} from './preview-protocol'
import { previewHtml } from './preview-html'
import { ImageStore, type PreviewResources, releaseResources } from './preview-resources'

const FORMATS: Record<ExportFormat, { label: string; extension: string; filter: string }> = {
  pdf: { label: 'PDF', extension: 'pdf', filter: 'PDF' },
  html: { label: 'HTML', extension: 'html', filter: 'HTML' },
  pptx: { label: 'PowerPoint', extension: 'pptx', filter: 'PowerPoint' },
}

/** A glob that matches exactly this path in the deck's folder. */
const literalGlob = (path: string) => path.replace(/[[\]{}*?]/g, (char) => `[${char}]`)

interface Preview {
  panel: vscode.WebviewPanel
  /** The export drawn by the Webview from the deck it currently shows. */
  draw(drawing: ExportDrawing): Promise<{ data: string; encoding: 'utf8' | 'base64' }>
}

const isKoma = (document: vscode.TextDocument | undefined): document is vscode.TextDocument =>
  !!document &&
  document.languageId === 'koma' &&
  (document.uri.scheme === 'file' || document.uri.scheme === 'untitled')

export function registerPreview(context: vscode.ExtensionContext) {
  const runtime = vscode.Uri.joinPath(context.extensionUri, 'dist', 'preview')
  const previews = new Map<string, Preview>()

  function open(document: vscode.TextDocument): Preview {
    const key = document.uri.toString()
    const existing = previews.get(key)
    if (existing) {
      existing.panel.reveal(vscode.ViewColumn.Beside, true)
      return existing
    }
    const panel = vscode.window.createWebviewPanel(
      'koma.preview',
      'Koma Slide Preview',
      { viewColumn: vscode.ViewColumn.Beside, preserveFocus: true },
      // A hidden preview keeps its drawn slides, so showing it again is instant.
      { enableScripts: true, localResourceRoots: [runtime], retainContextWhenHidden: true },
    )
    const folder =
      document.uri.scheme === 'file' ? vscode.Uri.joinPath(document.uri, '..') : undefined
    const post = (message: HostMessage) => panel.webview.postMessage(message)
    let revision = 0
    let ready = false
    let closed = false
    /** The document or a file it reads changed while the preview was hidden. */
    let stale = false
    let timer: ReturnType<typeof setTimeout> | undefined
    /** Encoded pictures, and those the Webview holds, so an edit sends only what changed. */
    const images = new ImageStore()
    /** The slide the Webview shows, whose pictures are sent with the snapshot. */
    let shownPage = 0
    /** Done once the pictures that follow the latest snapshot are posted. */
    let delivered: Promise<void> = Promise.resolve()
    let watchedKey = ''
    let watched = new Set<string>()
    let watchers: vscode.Disposable[] = []
    // A reloaded Webview says `ready` again; exports wait for the snapshot sent to the Webview
    // that is loaded now.
    const deferred = () => {
      let resolve: () => void = () => {}
      const promise = new Promise<void>((done) => {
        resolve = done
      })
      const value = { promise, done: false, resolve: () => {} }
      value.resolve = () => {
        value.done = true
        resolve()
      }
      return value
    }
    let snapshot = deferred()
    const pending = new Map<number, { resolve(value: unknown): void; reject(error: Error): void }>()
    let exportId = 0

    /** The style sheet's unsaved text, when it is open and edited in VS Code. */
    const openText = (path: string) => {
      if (!folder) return undefined
      const file = join(folder.fsPath, ...path.split('/'))
      const open = vscode.workspace.textDocuments.find(
        (candidate) => candidate.uri.scheme === 'file' && candidate.uri.fsPath === file,
      )
      return open?.isDirty ? open.getText() : undefined
    }
    /** The path of `uri` in the deck's folder, when the preview reads it. */
    const watchedPath = (uri: vscode.Uri) => {
      if (!folder || uri.scheme !== 'file') return undefined
      const path = relative(folder.fsPath, uri.fsPath).split(sep).join('/')
      if (watched.has(path)) return path
      for (const entry of watched) if (entry.endsWith('/') && path.startsWith(entry)) return path
      return undefined
    }
    function watch(paths: string[]) {
      const key = paths.join('\n')
      if (!folder || key === watchedKey) return
      watchedKey = key
      watched = new Set(paths)
      for (const watcher of watchers) watcher.dispose()
      watchers = paths.flatMap((path) => {
        const pattern = path.endsWith('/') ? `${literalGlob(path)}**` : literalGlob(path)
        const watcher = vscode.workspace.createFileSystemWatcher(
          new vscode.RelativePattern(folder, pattern),
        )
        return [
          watcher,
          watcher.onDidChange(redraw),
          watcher.onDidCreate(redraw),
          watcher.onDidDelete(redraw),
        ]
      })
    }

    const send = async () => {
      const mine = ++revision
      if (closed || !ready || !vscode.workspace.isTrusted || document.isClosed) return
      const { version, uri } = document
      const text = document.getText()
      const inputs: PreviewResources = await releaseResources(text, uri.scheme === 'file' ? uri.fsPath : undefined, {
        openText,
        store: images,
        page: shownPage,
      }).catch(() => ({
        images: [],
        imageKeys: [],
        watched: [],
        problem: 'Local resources could not be read.',
      }))
      if (
        closed ||
        mine !== revision ||
        version !== document.version ||
        !vscode.workspace.isTrusted
      )
        return
      watch(inputs.watched)
      const { watched: _watched, sent, remaining, ...resources } = inputs
      const current = () => !closed && ready && mine === revision
      const posted = await post({
        kind: 'snapshot',
        revision: mine,
        text,
        name: uri.scheme === 'file' ? basename(uri.fsPath) : 'Untitled.koma',
        ...resources,
      })
      if (posted && current()) images.commit(resources.imageKeys ?? [], sent ?? [])
      // The other slides' pictures follow, so the shown slide is drawn without waiting for them.
      delivered = remaining
        ? remaining(current).then(async (rest) => {
            if (!posted || !current()) return
            const { sent: restSent, ...message } = rest
            const changed =
              message.images.length ||
              resources.pendingImages?.length ||
              message.problem !== resources.problem ||
              message.imageKeys.length !== resources.imageKeys?.length
            if (changed && (await post({ kind: 'images', revision: mine, ...message })) && current())
              images.commit(message.imageKeys, restSent)
          })
        : Promise.resolve()
      await delivered.catch(() => {})
      snapshot.resolve()
    }
    const redraw = () => {
      if (timer) clearTimeout(timer)
      timer = undefined
      // A hidden preview is drawn again when it is shown.
      if (!panel.visible) {
        stale = true
        return
      }
      timer = setTimeout(() => void send(), 120)
    }

    // Implicit cursor sync: follow the editor only when its cursor enters another slide, so
    // paging in the preview while typing on one slide is kept.
    const cursorSlide = (editor: vscode.TextEditor) =>
      shownSlideAt(editor.document.getText(), editor.document.offsetAt(editor.selection.active))
    const editor = vscode.window.visibleTextEditors.find((shown) => shown.document === document)
    let lastSlide = editor ? cursorSlide(editor) : undefined
    shownPage = lastSlide ?? 0

    const handlers = [
      panel.webview.onDidReceiveMessage((raw: unknown) => {
        const message = webviewMessage(raw)
        if (!message) return
        if (message.kind === 'ready') {
          ready = true
          stale = false
          images.reset()
          if (snapshot.done) snapshot = deferred()
          for (const waiting of pending.values()) waiting.reject(Error('The preview was reloaded.'))
          pending.clear()
          if (lastSlide !== undefined) void post({ kind: 'reveal', page: lastSlide })
          void send()
        } else if (message.kind === 'page') {
          shownPage = message.page
        } else if (message.kind === 'export') {
          void exportDeck(document, message.format)
        } else {
          const waiting = pending.get(message.id)
          pending.delete(message.id)
          if (message.kind === 'exported') waiting?.resolve(message)
          else waiting?.reject(Error(message.message))
        }
      }),
      vscode.workspace.onDidChangeTextDocument((event) => {
        if (event.document === document) redraw()
        else if (event.contentChanges.length && watchedPath(event.document.uri)?.endsWith('.css'))
          redraw()
      }),
      vscode.workspace.onDidSaveTextDocument((saved) => {
        if (saved === document || watchedPath(saved.uri)) redraw()
      }),
      vscode.workspace.onDidCloseTextDocument((closedDocument) => {
        if (closedDocument === document) panel.dispose()
        else if (watchedPath(closedDocument.uri)?.endsWith('.css')) redraw()
      }),
      vscode.window.onDidChangeTextEditorSelection((event) => {
        if (event.textEditor.document !== document) return
        const slide = cursorSlide(event.textEditor)
        if (slide === lastSlide) return
        lastSlide = slide
        shownPage = slide
        if (ready) void post({ kind: 'reveal', page: slide })
      }),
      // The Webview is kept while hidden; what changed meanwhile is drawn once it is shown.
      panel.onDidChangeViewState(() => {
        if (panel.visible && stale) {
          stale = false
          redraw()
        }
      }),
    ]
    panel.onDidDispose(() => {
      closed = true
      if (timer) clearTimeout(timer)
      for (const handler of [...handlers, ...watchers]) handler.dispose()
      for (const waiting of pending.values()) waiting.reject(Error('The preview was closed.'))
      pending.clear()
      previews.delete(key)
    })
    panel.webview.html = previewHtml({
      origin: panel.webview.cspSource,
      nonce: randomBytes(24).toString('base64'),
      url: (...paths) => String(panel.webview.asWebviewUri(vscode.Uri.joinPath(runtime, ...paths))),
    })
    context.subscriptions.push(panel)
    const preview: Preview = {
      panel,
      async draw(drawing) {
        if (!panel.visible) panel.reveal(undefined, true)
        // Export what the editor holds now, not the snapshot before the last keystrokes.
        if ((timer || stale) && ready) {
          clearTimeout(timer)
          timer = undefined
          stale = false
          await send()
        }
        await snapshot.promise
        // Every picture of the deck reaches the Webview before it draws the export.
        await delivered.catch(() => {})
        const id = ++exportId
        let expire: ReturnType<typeof setTimeout> | undefined
        const result = new Promise<unknown>((resolve, reject) => {
          pending.set(id, { resolve, reject })
          expire = setTimeout(() => {
            pending.delete(id)
            reject(Error('The preview took too long to draw the export.'))
          }, 300_000)
        })
        try {
          await post({ kind: 'draw-export', id, drawing })
          return (await result) as { data: string; encoding: 'utf8' | 'base64' }
        } finally {
          clearTimeout(expire)
        }
      },
    }
    previews.set(key, preview)
    return preview
  }

  async function exportDeck(document: vscode.TextDocument, format: ExportFormat) {
    if (!vscode.workspace.isTrusted || document.isClosed) return
    const { label, extension, filter } = FORMATS[format]
    let browser: string | undefined
    if (format === 'pdf') {
      try {
        browser = pdfBrowser()
      } catch (error) {
        const choice = await vscode.window.showErrorMessage(
          error instanceof BrowserMissing && !process.env.KOMA_CHROMIUM_EXECUTABLE_PATH
            ? BROWSER_MISSING_ADVICE
            : `${String((error as Error).message ?? error)}. ${BROWSER_MISSING_ADVICE}`,
          'Get Chrome',
          'Export to HTML',
        )
        if (choice === 'Get Chrome')
          void vscode.env.openExternal(vscode.Uri.parse('https://www.google.com/chrome/'))
        else if (choice === 'Export to HTML') void exportDeck(document, 'html')
        return
      }
    }
    const source = document.uri.scheme === 'file' ? document.uri.fsPath : undefined
    const stem = source ? basename(source, extname(source)) : 'Untitled'
    const near = source
      ? vscode.Uri.joinPath(document.uri, '..')
      : vscode.workspace.workspaceFolders?.[0]?.uri
    const target = await vscode.window.showSaveDialog({
      title: `Export to ${label}`,
      saveLabel: 'Export',
      filters: { [filter]: [extension] },
      ...(near ? { defaultUri: vscode.Uri.joinPath(near, `${stem}.${extension}`) } : {}),
    })
    if (!target) return
    const name = basename(target.fsPath || target.path)
    try {
      await vscode.window.withProgress(
        {
          location: vscode.ProgressLocation.Notification,
          title: `Exporting ${name}`,
        },
        async (progress) => {
          progress.report({ message: 'Drawing slides…' })
          const preview = previews.get(document.uri.toString()) ?? open(document)
          const drawn = await preview.draw(drawingFor(format))
          let bytes: Uint8Array = Buffer.from(drawn.data, drawn.encoding)
          if (format === 'pdf' && browser) {
            progress.report({ message: 'Printing PDF…' })
            bytes = await printPdf(browser, drawn.data)
          }
          await vscode.workspace.fs.writeFile(target, bytes)
        },
      )
    } catch (error) {
      void vscode.window.showErrorMessage(
        `Koma could not export ${name}: ${error instanceof Error ? error.message : String(error)}`,
      )
      return
    }
    const choice = await vscode.window.showInformationMessage(`Exported ${name}`, 'Open', 'Reveal')
    if (choice === 'Open') void vscode.env.openExternal(target)
    else if (choice === 'Reveal') void vscode.commands.executeCommand('revealFileInOS', target)
  }

  const activeKoma = () => {
    const document = vscode.window.activeTextEditor?.document
    return vscode.workspace.isTrusted && isKoma(document) ? document : undefined
  }
  context.subscriptions.push(
    vscode.commands.registerCommand('koma.openPreview', () => {
      const document = activeKoma()
      if (document) open(document)
    }),
    ...(['pdf', 'html', 'pptx'] as const).map((format) =>
      vscode.commands.registerCommand(
        `koma.export${format === 'pdf' ? 'Pdf' : format === 'html' ? 'Html' : 'Pptx'}`,
        () => {
          const document = activeKoma()
          if (document) void exportDeck(document, format)
        },
      ),
    ),
  )
}
