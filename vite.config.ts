import { globSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import solid from 'vite-plugin-solid'
import { defineConfig } from 'vitest/config'
import { buildEntries } from './scripts/build-entries.mjs'
import { buildStamp } from './scripts/build-stamp-plugin'
import { exportTestHooks } from './scripts/export-test-hooks-plugin'
import { komalangAlias } from './scripts/komalang-source.mjs'
import { distributionNotices } from './scripts/notices-plugin'
import { productName } from './scripts/product-name-plugin'
import { textFontSlices } from './scripts/text-font-slices-plugin'

const UNIT_TESTS = ['src/**/*.test.ts', 'packages/koma/src/**/*.test.ts']

const read = (file: string) => readFileSync(file, 'utf8')

/** Unit tests that mount the whole app in jsdom. */
const APP_TESTS = globSync(UNIT_TESTS).filter((file) =>
  /(app-harness|shared-app)\.test-util/.test(read(file)),
)

/** Property tests that check hundreds of generated cases. */
const PROPERTY_TESTS = globSync(UNIT_TESTS).filter(
  (file) =>
    !APP_TESTS.includes(file) &&
    [...read(file).matchAll(/numRuns:\s*([\d_]+)/g)].some(
      ([, runs]) => Number(runs?.replaceAll('_', '')) >= 300,
    ),
)

/**
 * A stage's worker count, or fewer when KOMA_STAGE_WORKERS asks for it. The cloud gate's 2-core
 * Ubuntu runner sets 1 so app and property tests run one at a time there, keeping their time
 * limits while not competing for the runner's two cores (CI-001); elsewhere the stage's own count.
 */
function stageWorkers(workers: number): number {
  const most = Number(process.env.KOMA_STAGE_WORKERS)
  return most > 0 ? Math.min(workers, most) : workers
}

/**
 * These two kinds need most of a CPU while their time limit runs, so each runs as a stage of its
 * own after the other unit tests, not beside them: the app tests two at a time, then the
 * property tests one at a time. Their checks and run counts are the same as anywhere.
 */
const STAGES = [
  // An app test's quiet budget is 10 s, not 5 s (AGE-1047). Most of an app test is jsdom
  // drawing the whole app and CodeMirror, and the app's own 500 ms autosave. On a 4+4-core M1
  // the whole stage's slowest test under the default limit took 2.0 s at a load of 4 (median
  // 0.35 s) and 3.5 s at a load of 11 (median 0.65 s); in gates, tests of 1 to 1.6 s timed out
  // at 5 s. A test that mounts an App of its own pays its first drawing (0.5 to 0.7 s) inside
  // its limit; a file sharing one App pays it in `beforeAll`.
  {
    name: 'app',
    include: APP_TESTS,
    maxWorkers: stageWorkers(2),
    groupOrder: 1,
    testTimeout: 10_000,
  },
  { name: 'property', include: PROPERTY_TESTS, maxWorkers: stageWorkers(1), groupOrder: 2 },
]

export default defineConfig(({ mode }) => ({
  plugins: [
    distributionNotices(true, mode === 'koma' ? 'koma' : 'app'),
    // Which build this is, and taking the place of the last one only once complete (CLI-016).
    buildStamp(),
    solid(),
    // The CJK text faces cut into slices, so a page loads only what its text uses, and the app
    // shell's file list. The `@komalang/koma` package has neither: its export page embeds whole
    // faces, and it is no app.
    ...(mode === 'koma' ? [] : [textFontSlices()]),
    // Browser tests' hooks on the export page, in development and e2e builds only.
    exportTestHooks(),
    // The page title is the product name from one place in the code (I18N-006).
    productName(),
  ],
  resolve: {
    alias: [
      // KomaDocs reads the language by its package name, from the package's source (AGE-1171).
      ...komalangAlias,
      // css-tree's source maps, which nothing asks for, stay out of the app (no-source-map.ts).
      {
        find: /^source-map-js\/lib\/source-map-generator\.js$/,
        replacement: fileURLToPath(
          new URL('./packages/koma/src/render/styles/no-source-map.ts', import.meta.url),
        ),
      },
    ],
  },
  build: {
    rollupOptions: {
      // The app, the export page, and in e2e builds the bench pages.
      input: buildEntries(mode),
    },
  },
  test: {
    environment: 'node',
    // Time limits are wall-clock budgets for a quiet machine (the default 5 s, a stage's own
    // `testTimeout`, or the number a test names through `loaded(ms)`), stretched by the load per
    // full-speed CPU when each file starts
    // (tests/unit/time-limit.ts). Several checkouts often test at once on one machine; the
    // checks and run counts stay the same, only the waiting grows, and on a machine with a CPU
    // to spare each limit is its quiet budget again.
    setupFiles: ['tests/unit/setup.ts'],
    passWithNoTests: true,
    projects: [
      {
        extends: true,
        test: { name: 'unit', include: UNIT_TESTS, exclude: [...APP_TESTS, ...PROPERTY_TESTS] },
      },
      ...STAGES.map(({ name, include, maxWorkers, groupOrder, testTimeout }) => ({
        extends: true as const,
        test: {
          name,
          include,
          maxWorkers,
          sequence: { groupOrder },
          ...(testTimeout ? { provide: { testTimeout } } : {}),
        },
      })),
    ],
  },
}))
