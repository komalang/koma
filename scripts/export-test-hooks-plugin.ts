import { existsSync } from 'node:fs'
import { resolve } from 'node:path'
import type { Plugin } from 'vite'

/** The app's test hooks for the export page; KomaDocs alone has them. */
export const EXPORT_PAGE_HOOKS = 'src/app/testing/export-page-hooks.ts'

/**
 * Adds the app's test hooks to the export page in development and e2e builds (CLI-006): the page
 * is on the public side and imports nothing of the app, but browser tests drive the app's modules
 * on it. Nothing is added in a release, in the `@komalang/koma` package (mode `koma`) or where the
 * hooks are not there, as in the language's own repository.
 */
export function exportTestHooks(): Plugin {
  const root = resolve(import.meta.dirname, '..')
  let wanted = false
  return {
    name: 'export-test-hooks',
    configResolved(config) {
      wanted =
        (config.command === 'serve' || config.mode === 'e2e') &&
        existsSync(resolve(root, EXPORT_PAGE_HOOKS))
    },
    // Before Vite reads the page's scripts, so the hooks are built with the page.
    transformIndexHtml: {
      order: 'pre',
      handler(html, context) {
        if (!wanted || !/(?:^|\/)export\.html$/.test(context.path)) return html
        return html.replace(
          '</body>',
          `    <script type="module" src="/${EXPORT_PAGE_HOOKS}"></script>\n  </body>`,
        )
      },
    },
  }
}
