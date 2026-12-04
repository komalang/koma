/**
 * The try-it embeds' build (EMB-001): the loader, the elements and the frame that draws, into
 * dist-embed/, which the language site's build copies beside its pages, or with `--outDir` into the
 * package for other sites (packages/embed, EMB-003). It is built from the
 * app's sources each time, never kept in the repository.
 */
import { resolve } from 'node:path'
import solid from 'vite-plugin-solid'
import { defineConfig } from 'vitest/config'
import { komalangAlias } from './scripts/komalang-source.mjs'

const ROOT = import.meta.dirname
const EMBED_OUT = resolve(ROOT, 'dist-embed')

export default defineConfig({
  root: resolve(ROOT, 'packages/koma/src/embed'),
  base: './',
  publicDir: false,
  resolve: { alias: komalangAlias },
  plugins: [solid()],
  build: {
    outDir: EMBED_OUT,
    emptyOutDir: true,
    // One folder, so the frame's page and every script find each other by name.
    assetsDir: '.',
    modulePreload: false,
    rollupOptions: {
      input: {
        loader: resolve(ROOT, 'packages/koma/src/embed/loader.ts'),
        frame: resolve(ROOT, 'packages/koma/src/embed/frame.html'),
      },
      output: {
        entryFileNames: '[name].js',
        chunkFileNames: '[name]-[hash].js',
        assetFileNames: '[name]-[hash][extname]',
      },
    },
  },
})
