// Where KomaDocs reads the Koma language from (ADR language-boundary, AGE-1171): one way, by its
// package name, `@komalang/koma` and its subpaths, from the package's own source in
// packages/koma/src/. The same map is tsconfig.json's `paths`.
import { fileURLToPath } from 'node:url'

/** The package's source folder, with its trailing slash. */
export const KOMALANG_SOURCE = fileURLToPath(new URL('../packages/koma/src/', import.meta.url))

/** Vite's aliases for `@komalang/koma` (the library entry) and `@komalang/koma/<path>`. */
export const komalangAlias = [
  { find: /^@komalang\/koma$/, replacement: `${KOMALANG_SOURCE}koma.ts` },
  { find: /^@komalang\/koma\//, replacement: KOMALANG_SOURCE },
]
