import { resolve } from 'node:path'
import { defineConfig } from 'vite'
import { cliBuildCommit } from '../../scripts/build-stamp-plugin.ts'

const root = resolve(import.meta.dirname, '../..')

/**
 * Standalone public-side build for `@komalang/koma` (ADR language-boundary):
 * builds the public `koma` library and `koma` CLI with zero KomaDocs app dependencies into
 * `dist-cli/`. The CLI finds its export page in the sibling `dist/` (`npm run build:export`),
 * as `dist-cli/koma.mjs` does at the repository root.
 */
export default defineConfig({
  root,
  publicDir: false,
  plugins: [cliBuildCommit()],
  build: {
    ssr: true,
    outDir: resolve(import.meta.dirname, 'dist-cli'),
    emptyOutDir: true,
    target: 'node22',
    rollupOptions: {
      input: {
        index: resolve(root, 'packages/koma/src/koma.ts'),
        koma: resolve(root, 'packages/koma/src/cli/main.ts'),
      },
      output: {
        entryFileNames: '[name].mjs',
        chunkFileNames: 'chunks/[name]-[hash].mjs',
        format: 'es',
      },
    },
  },
})
