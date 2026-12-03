// Follows a repository's own modules from its entry points: relative imports, dynamic imports,
// `new URL('./x', import.meta.url)` and a page's `<script src>`, over the files Git tracks. Used
// by the split rehearsal (REL-006) and by the notices of what `@komalang/koma` carries (SITE-008).
import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { join, posix } from 'node:path'

export const isCode = (file) => /\.(?:ts|tsx|mts|mjs|js|cjs)$/.test(file)
const IMPORT =
  /(?:import|export)[^'"]*?from\s*['"]([^'"]+)['"]|import\(\s*['"]([^'"]+)['"]\s*\)|^\s*import\s*['"]([^'"]+)['"]|new URL\(\s*['"](\.[^'"]+)['"],\s*import\.meta\.url/gm
const SCRIPT_SRC = /<script[^>]*\ssrc="([^"]+)"/g

const packageOf = (specifier) =>
  specifier.startsWith('@') ? specifier.split('/').slice(0, 2).join('/') : specifier.split('/')[0]

/** The files Git tracks in `source`. */
export function trackedFiles(source) {
  return execFileSync('git', ['ls-files', '-z'], { cwd: source, encoding: 'utf8' })
    .split('\0')
    .filter((file) => file && existsSync(join(source, file)))
}

function resolveLocal(tracked, from, specifier) {
  const base = posix.normalize(posix.join(posix.dirname(from), specifier.replace(/\?.*$/, '')))
  for (const candidate of [
    base,
    `${base}.ts`,
    `${base}.tsx`,
    `${base}.mjs`,
    `${base}.js`,
    `${base}/index.ts`,
    `${base}/index.tsx`,
  ])
    if (tracked.has(candidate)) return candidate
  return undefined
}

/**
 * Every tracked file reached from `entries` through relative imports and page scripts, the
 * packages they import, and the relative imports that resolve to no tracked file.
 */
export function importClosure(source, tracked, entries) {
  const files = new Set()
  const packages = new Set()
  const unresolved = []
  const stack = entries.filter((entry) => tracked.has(entry))
  while (stack.length > 0) {
    const file = stack.pop()
    if (files.has(file)) continue
    files.add(file)
    const found = localImports(source, tracked, file)
    stack.push(...found.targets)
    for (const pkg of found.packages) packages.add(pkg)
    unresolved.push(...found.unresolved)
  }
  return { files, packages, unresolved }
}

/** What one file imports: tracked files, packages, and relative imports that resolve to nothing. */
function localImports(source, tracked, file) {
  const found = { targets: [], packages: [], unresolved: [] }
  const html = file.endsWith('.html')
  if (!html && !isCode(file)) return found
  const text = readFileSync(join(source, file), 'utf8')
  // A page's scripts are `/x` from the repository root or `./x` beside the page.
  const specifiers = html
    ? [...text.matchAll(SCRIPT_SRC)].map(([, src]) =>
        src.startsWith('/') ? src : `./${posix.relative('.', src)}`,
      )
    : [...text.matchAll(IMPORT)].map((m) => m[1] ?? m[2] ?? m[3] ?? m[4])
  for (const specifier of specifiers) {
    if (!specifier.startsWith('.') && !specifier.startsWith('/')) {
      found.packages.push(packageOf(specifier))
      continue
    }
    const target = specifier.startsWith('/')
      ? tracked.has(specifier.slice(1)) && specifier.slice(1)
      : resolveLocal(tracked, file, specifier)
    if (target) found.targets.push(target)
    else found.unresolved.push(`${file} → ${specifier}`)
  }
  return found
}
