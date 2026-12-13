import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { resolve } from 'node:path'

const archive = resolve(process.argv[2])
const unzip = (...args) => execFileSync('unzip', args, { maxBuffer: 48 * 1024 * 1024 })
const files = unzip('-Z1', archive).toString().trim().split('\n').sort()
assert.deepEqual(
  files,
  [
    '[Content_Types].xml',
    'extension.vsixmanifest',
    ...[
      'dist/build-info.json',
      'dist/extension.cjs',
      'dist/server.cjs',
      'dist/preview/preview.css',
      'dist/preview/preview.js',
      ...[
        'NOTICE.txt',
        'OFL.txt',
        'manifest.json',
        'mono-400.woff2',
        'mono-700.woff2',
        'sans-400.woff2',
        'sans-500.woff2',
        'sans-700.woff2',
      ].map((name) => 'dist/preview/fonts/cjk/' + name),
      'language-configuration.json',
      'LICENSE.txt',
      'media/koma.png',
      'media/preview.gif',
      'package.json',
      'package.nls.json',
      'package.nls.ja.json',
      'readme.md',
      'syntaxes/koma.tmLanguage.json',
      'THIRD-PARTY-NOTICES.txt',
    ].map((name) => `extension/${name}`),
  ].sort(),
)
const read = (name) => unzip('-p', archive, name)
const metadata = read('extension.vsixmanifest').toString()
assert.doesNotMatch(metadata, /TargetPlatform=/i)
assert.doesNotMatch(metadata, /Microsoft\.VisualStudio\.Code\.PreRelease/i)
assert.match(metadata, /<GalleryFlags>Public<\/GalleryFlags>/)
const manifest = JSON.parse(read('extension/package.json'))
assert.equal(`${manifest.publisher}.${manifest.name}`, 'komalang.koma')
assert.equal(manifest.engines.vscode, '^1.146.0')
assert.equal(manifest.preview, undefined)
assert.equal(manifest.license, 'Apache-2.0')
assert.match(manifest.version, /^\d+\.\d+\.\d+$/)
if (process.env.EXTENSION_VERSION) assert.equal(manifest.version, process.env.EXTENSION_VERSION)
assert.deepEqual(
  manifest.contributes.commands.map(({ command }) => command),
  ['koma.openPreview', 'koma.exportPdf', 'koma.exportHtml', 'koma.exportPptx'],
)
assert.equal(manifest.capabilities.untrustedWorkspaces.supported, false)
const stamp = JSON.parse(read('extension/dist/build-info.json'))
assert.equal(stamp.extension, 'komalang.koma')
assert.equal(stamp.version, manifest.version)
assert.equal(stamp.channel, 'stable')
assert.match(stamp.commit, /^[a-f0-9]{40}$/)
assert.match(stamp.languageCommit, /^[a-f0-9]{40}$/)
assert.equal(
  stamp.languageLayout,
  process.env.KOMA_LOCAL_REHEARSAL === '1' ? 'monorepo-rehearsal' : 'public',
)
const readme = read('extension/readme.md').toString()
assert.match(readme, /\[KomaDocs\]\(https:\/\/komadocs\.com\/\)/)
assert.match(readme, /https:\/\/raw\.githubusercontent\.com\/komalang\/koma\/main\/extensions\/vscode\/marketplace\/media\/preview\.gif/)
assert.doesNotMatch(readme, /github\.com\/komalang\/koma\/raw\/HEAD\/media\//)
assert.match(read('extension/LICENSE.txt').toString(), /Apache License/)
assert.match(read('extension/THIRD-PARTY-NOTICES.txt').toString(), /vscode-languageclient@/)
const icon = read('extension/media/koma.png')
assert.equal(icon.subarray(1, 4).toString(), 'PNG')
assert.equal(icon.readUInt32BE(16), 256)
assert.equal(icon.readUInt32BE(20), 256)
for (const bundle of ['extension.cjs', 'server.cjs', 'preview/preview.js', 'preview/preview.css']) {
  const text = read(`extension/dist/${bundle}`).toString()
  assert.ok(
    !/sourceMappingURL=|\/Users\/[^/]+\/|\/private\/tmp\/|koma-local\.koma-preview/.test(text),
    `${bundle} contains build paths, development identifiers or source maps`,
  )
}
console.log(`Verified ${files.length} VSIX entries, manifest, licenses and build ${stamp.commit}`)
