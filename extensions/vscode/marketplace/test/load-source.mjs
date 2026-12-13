import { mkdtemp, rm } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { after } from 'node:test'
import { build } from 'esbuild'
import { nodeBundleOptions } from '../scripts/bundle-options.mjs'
import { languageSource } from '../scripts/language-source.mjs'

const extension = resolve(import.meta.dirname, '..')
const require = createRequire(import.meta.url)
const folders = []
after(() => Promise.all(folders.map((folder) => rm(folder, { recursive: true, force: true }))))

/** An extension source module bundled as the build bundles it, against the reviewed language. */
export async function loadSource(name) {
  const outdir = await mkdtemp(join(tmpdir(), 'koma-ext-test-'))
  folders.push(outdir)
  await build({
    ...nodeBundleOptions(languageSource(), extension),
    entryPoints: [resolve(extension, 'src', `${name}.ts`)],
    outdir,
    logLevel: 'error',
  })
  return require(join(outdir, `${name}.cjs`))
}
