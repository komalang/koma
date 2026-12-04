import { existsSync, readFileSync } from 'node:fs'
import { dirname, relative, resolve } from 'node:path'

const root = resolve(__dirname, '../../../..')

/** A module's static imports: what loads with it, leaving out types and `import()`. */
function staticImports(file: string): string[] {
  const text = readFileSync(file, 'utf8')
  const found: string[] = []
  for (const m of text.matchAll(
    /(?:^|\n)\s*(?:import|export)\s+(type\s+)?(?:[^'";]*?\sfrom\s+)?['"]([^'"]+)['"]/g,
  ))
    if (!m[1]) found.push((m[2] ?? '').replace(/\?.*$/, ''))
  return found
}

function resolveModule(from: string, spec: string): string | undefined {
  if (!spec.startsWith('.')) return undefined
  const base = resolve(dirname(from), spec)
  for (const candidate of [base, `${base}.ts`, `${base}.tsx`, `${base}/index.ts`])
    if (existsSync(candidate) && !candidate.endsWith('/')) {
      if (candidate === base && !/\.(ts|tsx|koma|css|json)$/.test(base)) continue
      return candidate
    }
  return undefined
}

/** Everything `koma` loads before it knows the command: the entry and its static imports. */
export function eagerlyLoaded(entry: string) {
  const files = new Set<string>()
  const packages = new Set<string>()
  const queue = [resolve(root, entry)]
  while (queue.length) {
    const file = queue.pop() as string
    if (files.has(file)) continue
    files.add(file)
    if (!/\.tsx?$/.test(file)) continue
    for (const spec of staticImports(file)) {
      const next = resolveModule(file, spec)
      if (next) queue.push(next)
      else if (!spec.startsWith('.')) packages.add(spec)
    }
  }
  return { files: [...files].map((file) => relative(root, file)), packages: [...packages] }
}
