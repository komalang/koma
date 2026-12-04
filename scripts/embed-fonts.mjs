/**
 * The text faces of the try-it embeds' drawing frame (EMB-001): the app's own Noto CJK fonts
 * (public/fonts/cjk, SIL OFL 1.1), cut at build time into woff2 slices, each declared with its
 * `unicode-range`, so a drawing loads only the slices its text uses. Latin and kana each have a
 * slice; ideographs are ranked by how often the repository's own Japanese text uses them, so the
 * common ones share a few small slices, and the rest follow in code-point order. Nothing is fetched
 * from anywhere else; the licence goes beside the slices. The app's build carries the same slices
 * (scripts/text-font-slices-plugin.ts).
 *
 * The ranking is kept in `scripts/cjk-common.txt`, so a change of the docs does not cut every
 * slice again; `--rank` writes it afresh from the repository's text.
 *
 *   node scripts/embed-fonts.mjs --out dist-embed/fonts/cjk
 *   node scripts/embed-fonts.mjs --rank
 */
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import {
  copyFileSync,
  cpSync,
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import { availableParallelism, homedir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { isMainThread, parentPort, Worker, workerData } from 'node:worker_threads'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const FONTS = join(root, 'public/fonts/cjk')
const LEGACY_CACHE = join(root, 'node_modules/.cache/koma-embed-fonts')

/**
 * The families the embeds carry (`TEXT_FONT_FAMILIES` in packages/koma/src/core/model/text-font-roles.ts): the
 * public roles alone, as the `koma` command carries them (PUBLIC_FONT_ROLES). No built-in theme
 * or sample names the serif face, which stays with KomaDocs (AGE-1185).
 */
export const FAMILIES = {
  sans: 'Noto Sans CJK JP',
  mono: 'Noto Sans Mono CJK JP',
}
/** The faces of each family and the weights each answers (`TEXT_FONT_WEIGHTS`, THM-015). */
export const WEIGHTS = {
  sans: { 400: '400', 500: '500 600', 700: '700' },
  mono: { 400: '400', 700: '700' },
}

/**
 * The families KomaDocs' own page draws with: every role, the serif face as well, which a deck
 * may name (THM-001). The app's build slices these (scripts/text-font-slices-plugin.ts) into a
 * cache of its own, so the embeds' public set is never widened.
 */
export const APP_FAMILIES = {
  sans: FAMILIES.sans,
  serif: 'Noto Serif CJK JP',
  mono: FAMILIES.mono,
}
export const APP_WEIGHTS = {
  sans: WEIGHTS.sans,
  serif: { 400: '400', 700: '700' },
  mono: WEIGHTS.mono,
}

/** The embeds' faces, and the app's. */
const EMBED_FACES = { families: FAMILIES, weights: WEIGHTS }
export const APP_FACES = { families: APP_FAMILIES, weights: APP_WEIGHTS }

/** How many of the most used ideographs share a slice, and how many of the rest. */
const COMMON_SLICE = 256
const REST_SLICE = 512

const isLatin = (cp) =>
  cp <= 0x24f || (cp >= 0x2000 && cp <= 0x206f) || (cp >= 0x20a0 && cp <= 0x20cf)
const isKana = (cp) =>
  (cp >= 0x3000 && cp <= 0x30ff) || (cp >= 0x31f0 && cp <= 0x31ff) || (cp >= 0xff00 && cp <= 0xffef)
const isIdeograph = (cp) =>
  (cp >= 0x3400 && cp <= 0x4dbf) ||
  (cp >= 0x4e00 && cp <= 0x9fff) ||
  (cp >= 0xf900 && cp <= 0xfaff) ||
  (cp >= 0x20000 && cp <= 0x3ffff)

/** The repository's Japanese writing: the specification, the docs, the samples and the screens. */
export function corpus() {
  return execFileSync(
    'git',
    ['ls-files', '*.md', '*.koma', '*.html', 'src/i18n/messages/ja.ts', 'src/i18n/messages/ja/'],
    {
      cwd: root,
      encoding: 'utf8',
    },
  )
    .split('\n')
    .filter(Boolean)
    .map((file) => {
      try {
        return readFileSync(join(root, file), 'utf8')
      } catch {
        return ''
      }
    })
    .join('\n')
}

/** Ideographs by how often the text uses them, most first; ties in code-point order. */
export function ranked(text) {
  const counts = new Map()
  for (const char of text) {
    const cp = char.codePointAt(0)
    if (isIdeograph(cp)) counts.set(cp, (counts.get(cp) ?? 0) + 1)
  }
  return [...counts].sort((a, b) => b[1] - a[1] || a[0] - b[0]).map(([cp]) => cp)
}

/** The kept ranking of the ideographs, most used first (`--rank` writes it). */
export const RANKING = join(root, 'scripts/cjk-common.txt')

/** The ideographs in the kept ranking's order, or ranked afresh where none is kept. */
export function common() {
  if (!existsSync(RANKING)) return ranked(corpus())
  return [...readFileSync(RANKING, 'utf8').replace(/\s/g, '')].map((char) => char.codePointAt(0))
}

/** A font's code points cut into named slices. */
export function slices(codePoints, ranking) {
  const have = new Set(codePoints)
  const taken = new Set()
  const out = []
  const take = (name, list) => {
    const kept = list.filter((cp) => have.has(cp) && !taken.has(cp))
    for (const cp of kept) taken.add(cp)
    if (kept.length) out.push({ name, codePoints: kept.sort((a, b) => a - b) })
  }
  const sorted = [...have].sort((a, b) => a - b)
  take('latin', sorted.filter(isLatin))
  take('kana', sorted.filter(isKana))
  const used = ranking.filter((cp) => have.has(cp))
  for (let i = 0; i * COMMON_SLICE < used.length; i++)
    take(`c${String(i).padStart(2, '0')}`, used.slice(i * COMMON_SLICE, (i + 1) * COMMON_SLICE))
  const rest = sorted.filter((cp) => !taken.has(cp))
  for (let i = 0; i * REST_SLICE < rest.length; i++)
    take(`r${String(i).padStart(2, '0')}`, rest.slice(i * REST_SLICE, (i + 1) * REST_SLICE))
  return out
}

/** `unicode-range` for a sorted list: runs written as ranges. */
export function unicodeRange(codePoints) {
  const parts = []
  for (let i = 0; i < codePoints.length; ) {
    let j = i
    while (j + 1 < codePoints.length && codePoints[j + 1] === codePoints[j] + 1) j++
    const hex = (cp) => cp.toString(16).toUpperCase()
    parts.push(
      i === j ? `U+${hex(codePoints[i])}` : `U+${hex(codePoints[i])}-${hex(codePoints[j])}`,
    )
    i = j + 1
  }
  return parts.join(',')
}

/**
 * Persistent cache directory outside `node_modules` so `npm ci` and fresh worktrees reuse cut
 * slices without regenerating them.
 */
export function resolveCacheDir(env = process.env) {
  const explicit = env.KOMA_FONT_CACHE_DIR?.trim()
  if (explicit) return resolve(explicit)
  const xdg = env.XDG_CACHE_HOME?.trim()
  if (xdg) return join(resolve(xdg), 'koma-embed-fonts')
  return join(homedir(), '.cache', 'koma-embed-fonts')
}

/** Where the app's slices are cut: beside the embeds', never in the same folder. */
export function resolveAppCacheDir(env = process.env) {
  return `${resolveCacheDir(env)}-app`
}

/** Content hash for the current script, ideograph ranking, and bundled CJK faces. */
export function cacheStamp(ranking = common(), faces = EMBED_FACES) {
  const stamp = createHash('sha256')
    .update(readFileSync(fileURLToPath(import.meta.url)))
    .update(ranking.join(','))
    .update(JSON.stringify(faces))
  for (const role of Object.keys(faces.families))
    for (const weight of Object.keys(faces.weights[role]))
      stamp.update(readFileSync(join(FONTS, `${role}-${weight}.woff2`)))
  return stamp.digest('hex')
}

function hasValidStamp(dir, digest) {
  const stampFile = join(dir, 'stamp.txt')
  return existsSync(stampFile) && readFileSync(stampFile, 'utf8') === digest
}

function replaceDirAtomically(staging, target) {
  mkdirSync(dirname(target), { recursive: true })
  rmSync(target, { recursive: true, force: true })
  try {
    renameSync(staging, target)
  } catch {
    // Fallback if staging and target are on different filesystems.
    cpSync(staging, target, { recursive: true })
    rmSync(staging, { recursive: true, force: true })
  }
}

async function runSliceJobsInParallel(jobs, outDir) {
  const workerCount = Math.max(1, Math.min(availableParallelism(), 8, jobs.length))
  if (workerCount <= 1) {
    const { default: subsetFont } = await import('subset-font')
    const buffers = new Map()
    for (const job of jobs) {
      let woff2 = buffers.get(job.file)
      if (!woff2) {
        woff2 = readFileSync(job.file)
        buffers.set(job.file, woff2)
      }
      writeFileSync(
        join(outDir, job.name),
        await subsetFont(woff2, job.text, { targetFormat: 'woff2' }),
      )
    }
    return
  }

  const buckets = Array.from({ length: workerCount }, () => [])
  jobs.forEach((job, index) => {
    buckets[index % workerCount].push(job)
  })

  const selfUrl = new URL(import.meta.url)
  await Promise.all(
    buckets
      .filter((bucket) => bucket.length > 0)
      .map(
        (bucket) =>
          new Promise((resolveWorker, rejectWorker) => {
            const worker = new Worker(selfUrl, {
              workerData: { komaFontSliceWorker: true, jobs: bucket, outDir },
            })
            worker.on('message', (msg) => {
              if (msg?.ok) resolveWorker()
              else rejectWorker(new Error(msg?.error ?? 'Font slice worker failed'))
            })
            worker.on('error', rejectWorker)
            worker.on('exit', (code) => {
              if (code !== 0) rejectWorker(new Error(`Font slice worker exited with code ${code}`))
            })
          }),
      ),
  )
}

/** Where the cut slices are kept, with their `slices.css`, cut first when out of date. */
export async function cutSlices(cacheDir = resolveCacheDir(), faces = EMBED_FACES) {
  await cut(cacheDir, faces)
  return cacheDir
}

export async function build(out, cacheDir = resolveCacheDir()) {
  await cut(cacheDir)
  rmSync(out, { recursive: true, force: true })
  mkdirSync(dirname(out), { recursive: true })
  cpSync(cacheDir, out, { recursive: true, filter: (from) => !from.endsWith('stamp.txt') })
  return out
}

async function cut(out, faces = EMBED_FACES) {
  const ranking = common()
  const digest = cacheStamp(ranking, faces)
  // Check cache hit before loading fontkit/subset-font WASM.
  if (hasValidStamp(out, digest)) return out
  // Reuse a valid legacy cache under node_modules/.cache if present.
  if (faces === EMBED_FACES && out !== LEGACY_CACHE && hasValidStamp(LEGACY_CACHE, digest)) {
    const staging = `${out}.migrate.${process.pid}`
    rmSync(staging, { recursive: true, force: true })
    mkdirSync(dirname(out), { recursive: true })
    cpSync(LEGACY_CACHE, staging, { recursive: true })
    replaceDirAtomically(staging, out)
    return out
  }

  const { openSync } = await import('fontkit')
  const staging = `${out}.tmp.${process.pid}`
  rmSync(staging, { recursive: true, force: true })
  mkdirSync(staging, { recursive: true })

  const rules = []
  const jobs = []
  for (const [role, family] of Object.entries(faces.families))
    for (const [weight, answers] of Object.entries(faces.weights[role])) {
      const file = join(FONTS, `${role}-${weight}.woff2`)
      const codePoints = openSync(file).characterSet
      for (const slice of slices(codePoints, ranking)) {
        const name = `${role}-${weight}.${slice.name}.woff2`
        const text = slice.codePoints.map((cp) => String.fromCodePoint(cp)).join('')
        jobs.push({ file, name, text })
        rules.push(
          `@font-face{font-family:"${family}";font-style:normal;font-weight:${answers};font-display:swap;src:url("${name}") format("woff2");unicode-range:${unicodeRange(slice.codePoints)};}`,
        )
      }
    }

  try {
    await runSliceJobsInParallel(jobs, staging)
    writeFileSync(
      join(staging, 'slices.css'),
      `/* Noto CJK, SIL Open Font License 1.1 (OFL.txt), sliced for the try-it embeds (EMB-001). */\n${rules.join('\n')}\n`,
    )
    copyFileSync(join(FONTS, 'OFL.txt'), join(staging, 'OFL.txt'))
    writeFileSync(join(staging, 'stamp.txt'), digest)
    replaceDirAtomically(staging, out)
  } catch (error) {
    rmSync(staging, { recursive: true, force: true })
    throw error
  }
  return out
}

if (!isMainThread && workerData?.komaFontSliceWorker) {
  try {
    const { default: subsetFont } = await import('subset-font')
    const buffers = new Map()
    for (const job of workerData.jobs) {
      let woff2 = buffers.get(job.file)
      if (!woff2) {
        woff2 = readFileSync(job.file)
        buffers.set(job.file, woff2)
      }
      writeFileSync(
        join(workerData.outDir, job.name),
        await subsetFont(woff2, job.text, { targetFormat: 'woff2' }),
      )
    }
    parentPort?.postMessage({ ok: true })
  } catch (error) {
    parentPort?.postMessage({ ok: false, error: String(error) })
  }
} else if (
  isMainThread &&
  import.meta.url === pathToFileURL(process.argv[1] ?? '').href &&
  process.argv.includes('--rank')
) {
  const ideographs = ranked(corpus()).map((cp) => String.fromCodePoint(cp))
  const lines = []
  for (let i = 0; i < ideographs.length; i += 64) lines.push(ideographs.slice(i, i + 64).join(''))
  writeFileSync(RANKING, `${lines.join('\n')}\n`)
  console.log(`${ideographs.length} ideographs ranked in ${RANKING}`)
} else if (isMainThread && import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const at = process.argv.indexOf('--out')
  const out = resolve(at > 0 ? process.argv[at + 1] : join(root, 'dist-embed/fonts/cjk'))
  const started = performance.now()
  await build(out)
  console.log(`embed fonts in ${out} (${Math.round(performance.now() - started)} ms)`)
}
