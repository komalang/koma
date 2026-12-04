import { globSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { defineConfig } from 'vite'
import solid from 'vite-plugin-solid'

const src = resolve(import.meta.dirname, 'src')

/**
 * Each public module of `@komalang/koma` on its own (REL-008): `dist-lib/<path>.mjs`, beside the
 * declarations `tsc -p tsconfig.lib.json` writes, so a KomaDocs built apart from this repository
 * imports `@komalang/koma/<path>` as the repository's KomaDocs does from the source. Packages
 * stay imports; style sheets are copied as they are written.
 */
const copyStyleSheets = {
  name: 'copy-style-sheets',
  generateBundle(this: { emitFile: (file: object) => void }) {
    for (const file of globSync('**/*.css', { cwd: src }))
      this.emitFile({ type: 'asset', fileName: file, source: readFileSync(resolve(src, file)) })
  },
}

export default defineConfig({
  root: src,
  publicDir: false,
  plugins: [solid(), copyStyleSheets],
  build: {
    outDir: resolve(import.meta.dirname, 'dist-lib'),
    emptyOutDir: false,
    target: 'es2023',
    minify: false,
    cssCodeSplit: true,
    lib: {
      entry: globSync('**/*.{ts,tsx}', { cwd: src })
        .filter((file) => !/\.test(-util)?\.tsx?$|\.d\.ts$/.test(file))
        .map((file) => resolve(src, file)),
      formats: ['es'],
    },
    rollupOptions: {
      // Packages stay imports, and so do plain style-sheet imports: the sheet itself is copied
      // beside the module, so a consumer's bundler loads it as it loads ours.
      external: (id) =>
        /\.css$/.test(id) || (!id.startsWith('.') && !id.startsWith('/') && !id.startsWith('\0')),
      output: {
        preserveModules: true,
        preserveModulesRoot: src,
        entryFileNames: '[name].mjs',
        chunkFileNames: '_/[name]-[hash].mjs',
        assetFileNames: '_/[name]-[hash][extname]',
      },
    },
  },
})
