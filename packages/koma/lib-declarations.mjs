#!/usr/bin/env node
// Turns the declarations `tsc -p tsconfig.lib.json` writes into `dist-lib/` into ES module
// declarations a strict consumer reads (REL-008): `<path>.d.ts` becomes `<path>.d.mts`, beside
// `<path>.mjs`, and each relative specifier names the module file, as `nodenext` requires.
//
//   node lib-declarations.mjs [dist-lib]
import { existsSync, globSync, readFileSync, renameSync, unlinkSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'

const out = resolve(import.meta.dirname, process.argv[2] ?? 'dist-lib')
const SPECIFIER =
  /(\bfrom\s*|\bimport\s*\(\s*|^\s*import\s+|\bexport\s*\*\s*from\s*)(['"])(\.{1,2}\/[^'"\n]*)\2/gm

/** The module file a relative specifier in `file` names, or the specifier as it is. */
export function moduleSpecifier(file, spec, exists = existsSync) {
  if (/\.(?:mjs|css|json)$/.test(spec)) return spec
  const target = join(dirname(file), spec)
  if (exists(`${target}.d.ts`) || exists(`${target}.d.mts`)) return `${spec}.mjs`
  if (exists(join(target, 'index.d.ts')) || exists(join(target, 'index.d.mts')))
    return `${spec}/index.mjs`
  return spec
}

const files = globSync('**/*.d.ts', { cwd: out }).map((file) => join(out, file))
const unresolved = []
for (const file of files) {
  const text = readFileSync(file, 'utf8').replace(SPECIFIER, (_whole, head, quote, spec) => {
    const next = moduleSpecifier(file, spec)
    if (next === spec && !/\.(?:mjs|css|json)$/.test(spec)) unresolved.push(`${file}: ${spec}`)
    return `${head}${quote}${next}${quote}`
  })
  writeFileSync(file, text)
}
for (const file of files) renameSync(file, file.replace(/\.d\.ts$/, '.d.mts'))
for (const map of globSync('**/*.d.ts.map', { cwd: out })) unlinkSync(join(out, map))
if (unresolved.length > 0) {
  process.stderr.write(
    `lib-declarations: ${unresolved.length} relative specifier(s) name no module:\n${unresolved.join('\n')}\n`,
  )
  process.exit(1)
}
process.stdout.write(`lib-declarations: ${files.length} declaration files\n`)
