import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import type { Plugin, ViteDevServer } from 'vite'
import { pdfAssetInventory } from './pdf-asset-licenses.mjs'
import { PUBLIC_FONT_ROLES, textFontAssets } from './text-font-assets.mjs'

/**
 * Every app and site distribution carries the same notices and font corresponding source. The
 * `@komalang/koma` package (`koma`) carries its own: what its build can reach, and the text faces
 * it ships (PUBLIC_FONT_ROLES), so it reads nothing of KomaDocs.
 */
export function distributionNotices(withPdfAssets = false, target: 'app' | 'koma' = 'app'): Plugin {
  const root = resolve(import.meta.dirname, '..')
  const koma = target === 'koma'
  const noticesFile = koma ? 'packages/koma/notices.txt' : 'sites/komadocs/public/notices.txt'
  const files = () => [
    { fileName: 'notices.txt', source: readFileSync(resolve(root, noticesFile)) },
    ...pdfAssetInventory(root).files,
    ...textFontAssets(root, koma ? PUBLIC_FONT_ROLES : undefined).files.filter((file) =>
      file.fileName.endsWith('NOTICE.txt'),
    ),
  ]
  const serve = (server: Pick<ViteDevServer, 'middlewares'>) => {
    // Read only when a notice or a source it promises is asked for: a test run never asks.
    let served: ReturnType<typeof files> | undefined
    server.middlewares.use((request, response, next) => {
      const path = request.url?.split('?')[0] ?? ''
      const servedName =
        /^\/(?:notices\.txt|fonts\/cjk\/NOTICE\.txt|pdf-asset-inventory\.json|sources\/[\w.-]+\.tar\.gz)$/
      if (!servedName.test(path)) return next()
      served ??= files()
      const file = served.find((file) => path === `/${file.fileName}`)
      if (!file) return next()
      response.removeHeader('Content-Encoding')
      response.setHeader('Content-Length', Buffer.byteLength(file.source))
      response.setHeader(
        'Content-Type',
        file.fileName.endsWith('.gz')
          ? 'application/gzip'
          : file.fileName.endsWith('.json')
            ? 'application/json'
            : 'text/plain; charset=utf-8',
      )
      response.end(file.source)
    })
  }
  let building = false
  return {
    name: 'distribution-notices',
    configResolved(config) {
      building = config.command === 'build'
    },
    // Every build checks that its notices are current; the development and test servers ship
    // nothing, and `npm run check` checks them too.
    buildStart() {
      if (!building) return
      const check = koma ? ['--koma', '--check'] : ['--check']
      execFileSync(process.execPath, [resolve(root, 'scripts/notices.mjs'), ...check], {
        cwd: root,
      })
    },
    generateBundle(_options, bundle) {
      const inventory = pdfAssetInventory(root).inventory
      const known = new Set(
        inventory.groups.flatMap((group) => group.assets.map((asset) => asset.sha256)),
      )
      const emitted = new Set<string>()
      for (const [name, asset] of Object.entries(bundle)) {
        if (name.includes('quickjs-eval'))
          this.error('The unused PDF scripting sandbox must not be distributed')
        if (
          asset.type !== 'asset' ||
          !/(?:Foxit|LiberationSans|openjpeg|jbig2|qcms_bg|\.bcmap$)/.test(name)
        )
          continue
        const sha256 = createHash('sha256').update(asset.source).digest('hex')
        emitted.add(sha256)
        if (!known.has(sha256)) this.error(`Unreviewed PDF data asset: ${name}`)
      }
      if (withPdfAssets)
        for (const group of inventory.groups) {
          for (const asset of group.assets.filter((asset) => !asset.path.startsWith('cmaps/'))) {
            if (!emitted.has(asset.sha256))
              this.error(`Required PDF font or codec is missing: ${asset.path}`)
          }
        }
      for (const file of files()) this.emitFile({ type: 'asset', ...file })
    },
    configureServer: serve,
    configurePreviewServer: serve,
  }
}
