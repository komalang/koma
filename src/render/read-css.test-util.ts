import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const IMPORT_RE = /^\s*@import\s+["'](\.[^"']+)["'](?:\s+[^;]*)?;\s*$/gm

/** Read a CSS file, recursively expanding local `@import "./..."` partials for static CSS tests. */
export function readBundledCss(file: string | URL): string {
  const fullPath = file instanceof URL ? fileURLToPath(file) : resolve(file)
  const dir = dirname(fullPath)
  const raw = readFileSync(fullPath, 'utf8')
  return raw.replace(IMPORT_RE, (_, rel: string) => readBundledCss(resolve(dir, rel)))
}
