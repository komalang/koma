/**
 * The pages `vite build` makes. The app and the page the command line exports through
 * (ADR-0019) are in every app build. The end-to-end build (mode `e2e`) also carries the bench
 * pages its browser tests open. The `@komalang/koma` package's build (mode `koma`) carries the
 * export page alone, so no KomaDocs app code reaches the package (ADR language-boundary).
 */
export const RELEASE_MODE = 'release'
export const KOMA_MODE = 'koma'
const E2E_MODE = 'e2e'

const APP = { main: 'index.html', export: 'export.html' }

/** Bench pages that end-to-end tests open (tests/e2e/math-preview.spec.ts). */
const BENCH = { 'bench-math': 'bench/math.html' }

/** The build's entry pages for a Vite mode. */
export function buildEntries(mode) {
  if (mode === KOMA_MODE) return { export: APP.export }
  if (mode === RELEASE_MODE) return { ...APP }
  return mode === E2E_MODE ? { ...APP, ...BENCH } : { ...APP }
}
