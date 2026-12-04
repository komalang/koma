// Writes the notices for the code Koma bundles (sites/komadocs/public/notices.txt):
// every package the app depends on at run time, with its licence and its
// licence text. With --koma, writes the notices of what `@komalang/koma` carries
// (packages/koma/notices.txt): the packages its command line, library and export
// page can reach, the sans and mono text faces, the PDF reader's data and the math
// fonts, and nothing of KomaDocs alone (the serif face, the editor's fonts). With
// --check, fails if the file is out of date or if a package's licence is not one a
// released app can bundle as is.
import { execFileSync } from 'node:child_process'
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join, relative } from 'node:path'
import { editorFontAssets } from './editor-font-assets.mjs'
import { importClosure, trackedFiles } from './import-closure.mjs'
import { mathFontSources } from './math-font-sources.mjs'
import { pdfAssetInventory } from './pdf-asset-licenses.mjs'
import { portableCanvasNotices } from './portable-canvas-notices.mjs'
import { PUBLIC_FONT_ROLES, textFontAssets } from './text-font-assets.mjs'

const KOMA = process.argv.includes('--koma')
const OUT = KOMA ? 'packages/koma/notices.txt' : 'sites/komadocs/public/notices.txt'

/**
 * What the language's side ships: `@komalang/koma` (its library, command line and export page)
 * and the try-it embeds `@komalang/embed`, which carries these notices too.
 */
export const KOMA_ENTRIES = [
  'packages/koma/src/koma.ts',
  'packages/koma/src/cli/main.ts',
  'export.html',
  'packages/koma/src/embed/loader.ts',
  'packages/koma/src/embed/frame.html',
]
/** Licences that ask only for their notice to travel with the code. */
const PERMISSIVE = new Set([
  'MIT',
  'ISC',
  'BSD-2-Clause',
  'BSD-3-Clause',
  'Apache-2.0',
  '0BSD',
  'Unlicense',
  'CC0-1.0',
  'BlueOak-1.0.0',
  'Python-2.0',
  'OFL-1.1',
  'W3C',
  'Zlib',
])

/** Packages whose manifest names no licence, by the licence file they carry. */
const LICENCE_IN_FILE = { khroma: 'MIT' }

/**
 * Packages under a licence that asks more than a notice, bundled unchanged,
 * with what that licence asks for (Q-069).
 */
const ALLOWED = {
  elkjs: 'EPL-2.0: bundled unchanged by mermaid; its source is at https://github.com/kieler/elkjs',
}

/** What each ALLOWED licence's text must contain, so its full terms travel with the code. */
const ALLOWED_TEXT = { elkjs: /Eclipse Public License - v 2\.0/ }

/** Licences whose terms are the same text for every package (only the copyright line differs). */
const STANDARD_TEXT = {
  MIT: (holder) =>
    `MIT License\n\nCopyright (c) ${holder}\n\nPermission is hereby granted, free of charge, to any person obtaining a copy\nof this software and associated documentation files (the "Software"), to deal\nin the Software without restriction, including without limitation the rights\nto use, copy, modify, merge, publish, distribute, sublicense, and/or sell\ncopies of the Software, and to permit persons to whom the Software is\nfurnished to do so, subject to the following conditions:\n\nThe above copyright notice and this permission notice shall be included in all\ncopies or substantial portions of the Software.\n\nTHE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR\nIMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,\nFITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE\nAUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER\nLIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,\nOUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE\nSOFTWARE.`,
  ISC: (holder) =>
    `ISC License\n\nCopyright (c) ${holder}\n\nPermission to use, copy, modify, and/or distribute this software for any\npurpose with or without fee is hereby granted, provided that the above\ncopyright notice and this permission notice appear in all copies.\n\nTHE SOFTWARE IS PROVIDED "AS IS" AND THE AUTHOR DISCLAIMS ALL WARRANTIES\nWITH REGARD TO THIS SOFTWARE INCLUDING ALL IMPLIED WARRANTIES OF\nMERCHANTABILITY AND FITNESS. IN NO EVENT SHALL THE AUTHOR BE LIABLE FOR\nANY SPECIAL, DIRECT, INDIRECT, OR CONSEQUENTIAL DAMAGES OR ANY DAMAGES\nWHATSOEVER RESULTING FROM LOSS OF USE, DATA OR PROFITS, WHETHER IN AN\nACTION OF CONTRACT, NEGLIGENCE OR OTHER TORTIOUS ACTION, ARISING OUT OF\nOR IN CONNECTION WITH THE USE OR PERFORMANCE OF THIS SOFTWARE.`,
}

/** The copyright holder a manifest names, without contact details. */
const holder = (manifest) => {
  const author = manifest.author
  const name = typeof author === 'string' ? author : author?.name
  return (name ?? manifest.name).replace(/\s*[<(].*$/, '').trim()
}

/** Whether `licence` can be bundled: any choice of an OR, every part of an AND. */
const bundlable = (licence) =>
  licence
    .replace(/[()]/g, '')
    .split(/ OR /)
    .some((choice) => choice.split(/ AND /).every((part) => PERMISSIVE.has(part.trim())))

const root = process.cwd()

/** The installed folder of package `name` as seen from `from`, by Node's node_modules lookup. */
function installed(name, from) {
  for (let at = from; ; at = dirname(at)) {
    const path = join(at, 'node_modules', name)
    if (existsSync(join(path, 'package.json'))) return path
    if (at === root || dirname(at) === at) return undefined
  }
}

/**
 * The installed packages `@komalang/koma` can carry: those its entries import, and everything
 * they depend on at run time (dependencies, optional and peer ones that are installed). It is a
 * whole set to credit, never smaller than what the build bundles from them.
 */
function komaPackagePaths() {
  const { packages } = importClosure(root, new Set(trackedFiles(root)), KOMA_ENTRIES)
  const seen = new Set()
  const stack = [...packages]
    .filter((name) => !name.startsWith('node:'))
    .map((name) => installed(name, root))
    .filter(Boolean)
  while (stack.length > 0) {
    const path = stack.pop()
    if (seen.has(path)) continue
    seen.add(path)
    const manifest = JSON.parse(readFileSync(join(path, 'package.json'), 'utf8'))
    const names = Object.keys({
      ...manifest.dependencies,
      ...manifest.optionalDependencies,
      ...manifest.peerDependencies,
    })
    for (const name of names) {
      const found = installed(name, path)
      if (found) stack.push(found)
    }
  }
  return [...seen].sort()
}

const paths = KOMA
  ? komaPackagePaths()
  : execFileSync('npm', ['ls', '--omit=dev', '--all', '--parseable'], {
      encoding: 'utf8',
    })
      .split('\n')
      .filter((path) => path?.includes('/node_modules/'))
      // npm masks what looks like a secret in what it prints, such as a long hex part of the folder
      // the checkout is in; each package is found again from its node_modules part, under this root.
      .map((path) => join(root, path.slice(path.indexOf('/node_modules/') + 1)))

const packages = new Map()
for (const path of paths) {
  const manifest = JSON.parse(readFileSync(join(path, 'package.json'), 'utf8'))
  const key = `${manifest.name}@${manifest.version}`
  if (packages.has(key)) continue
  const licence =
    typeof manifest.license === 'string'
      ? manifest.license
      : (manifest.licenses ?? []).map((l) => l.type).join(' OR ') ||
        LICENCE_IN_FILE[manifest.name] ||
        'UNKNOWN'
  const files = readdirSync(path, { withFileTypes: true })
    .filter(
      (entry) =>
        entry.isFile() && /^(?:licen[cs]e(?:-mit|-apache-2\.0)?|copying)(?:\.|$)/i.test(entry.name),
    )
    .map((entry) => entry.name)
  const licenceTexts = files.map((file) => readFileSync(join(path, file), 'utf8').trim())
  const text = licenceTexts[0] ?? ''
  packages.set(key, {
    holder: holder(manifest),
    name: manifest.name,
    version: manifest.version,
    licence,
    text,
    licenceTexts,
    at: relative(root, path),
  })
}

// Include the reviewed lockfile variants whenever the package reaches Canvas.
const hasCanvas = !KOMA || [...packages.values()].some((pkg) => pkg.name === '@napi-rs/canvas')
const portable = hasCanvas
  ? portableCanvasNotices(
      packages,
      JSON.parse(readFileSync(join(root, 'node_modules/@napi-rs/canvas/package.json'), 'utf8')),
      JSON.parse(readFileSync(join(root, 'package-lock.json'), 'utf8')).packages,
    )
  : packages
// A package that carries no licence file still ships its licence's terms: MIT and ISC as their
// standard text with the manifest's holder, Apache-2.0 (one text for all) as the full text
// another bundled Apache-2.0 package carries, which also asks that recipients get a copy.
const apacheText = [...portable.values()].find(
  (pkg) => pkg.licence === 'Apache-2.0' && /Apache License\s+Version 2\.0/.test(pkg.text),
)?.text
for (const pkg of portable.values()) {
  if (pkg.text) continue
  const text = pkg.licence === 'Apache-2.0' ? apacheText : STANDARD_TEXT[pkg.licence]?.(pkg.holder)
  if (text) Object.assign(pkg, { text, standardText: true })
}
const sorted = [...portable.values()].sort((a, b) => a.name.localeCompare(b.name))
const notices = [
  KOMA ? 'Notices for the software koma bundles' : 'Notices for the software Koma bundles',
  '',
  'Koma is built with the open-source packages below. Each is listed with its version and licence,',
  'followed by the licence text the package carries.',
  ...(hasCanvas
    ? [
        'Reviewed optional native variants are listed for all lockfile platforms, independent of this host.',
      ]
    : []),
  '',
  ...sorted.map((pkg) => `- ${pkg.name} ${pkg.version} (${pkg.licence})`),
  '',
  pdfAssetInventory(root).notices,
  textFontAssets(root, KOMA ? PUBLIC_FONT_ROLES : undefined).notices,
  ...(KOMA ? [] : [editorFontAssets(root).notices]),
  '',
  ...mathFontSources(root, sorted).flatMap((notice) => [notice, '']),
  ...sorted.flatMap((pkg) => [
    '-'.repeat(72),
    `${pkg.name} ${pkg.version}`,
    `Licence: ${pkg.licence}`,
    ...(pkg.note ? [`Note: ${pkg.note}`] : []),
    ...(ALLOWED[pkg.name] ? [`Note: ${ALLOWED[pkg.name]}`] : []),
    ...(pkg.standardText
      ? ['Note: the package carries no licence file; the standard text of its licence follows.']
      : []),
    '',
    pkg.text,
    '',
  ]),
].join('\n')

const problems = sorted
  .filter((pkg) => !bundlable(pkg.licence) && !ALLOWED[pkg.name])
  .map((pkg) => `${pkg.name}@${pkg.version}: ${pkg.licence}`)
// Every package's licence terms travel in full, not only its name.
for (const pkg of sorted)
  if (!pkg.text) problems.push(`${pkg.name}@${pkg.version}: no licence text to bundle`)
// A licence that asks more than a notice must carry its full terms and say where the source is.
for (const pkg of sorted) {
  const terms = ALLOWED_TEXT[pkg.name]
  if (terms && !terms.test(pkg.text))
    problems.push(`${pkg.name}@${pkg.version}: the full ${pkg.licence} text is missing`)
  if (ALLOWED[pkg.name] && !/https:\/\//.test(ALLOWED[pkg.name]))
    problems.push(`${pkg.name}@${pkg.version}: the notice must say where its source is`)
}

if (process.argv.includes('--check')) {
  if (!existsSync(OUT) || readFileSync(OUT, 'utf8') !== notices)
    problems.push(`${OUT} is out of date: run npm run notices`)
  if (problems.length > 0) {
    console.error(problems.join('\n'))
    process.exit(1)
  }
  console.log(`notices: ${sorted.length} packages, all with licences that can be bundled`)
} else {
  writeFileSync(OUT, notices)
  console.log(`wrote ${OUT}: ${sorted.length} packages`)
  if (problems.length > 0) console.warn(`licences to look at:\n${problems.join('\n')}`)
}
