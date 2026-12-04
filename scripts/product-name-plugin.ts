import { existsSync } from 'node:fs'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import type { Plugin } from 'vite'

/** The app's names; KomaDocs alone has them (I18N-006). */
export const PRODUCT_FILE = 'packages/koma/src/core/product.ts'

/**
 * Writes the app's name into its pages' `%PRODUCT_NAME%` (I18N-006). The names are read when a
 * page holds the marker, so a build without the app's pages (the `@komalang/koma` package,
 * mode `koma`, or the language's own repository) needs nothing of KomaDocs.
 */
export function productName(): Plugin {
  const file = resolve(import.meta.dirname, '..', PRODUCT_FILE)
  return {
    name: 'product-name',
    async transformIndexHtml(html) {
      if (!html.includes('%PRODUCT_NAME%')) return html
      if (!existsSync(file)) throw Error(`${PRODUCT_FILE} is needed to name the app's pages`)
      const { PRODUCT_NAME } = await import(pathToFileURL(file).href)
      return html.replaceAll('%PRODUCT_NAME%', PRODUCT_NAME)
    },
  }
}
