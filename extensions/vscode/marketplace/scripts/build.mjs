import { execFileSync } from 'node:child_process'
import { copyFile, mkdir, readdir, readFile, writeFile } from 'node:fs/promises'
import { createRequire, isBuiltin } from 'node:module'
import { dirname, isAbsolute, relative, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { build } from 'esbuild'
import { assertSourceBoundary, languageSource } from './language-source.mjs'

const extension = resolve(import.meta.dirname, '..')
const language = languageSource()
const { root, src } = language
const outdir = resolve(extension, 'dist')
const require = createRequire(import.meta.url)
const json = async (path) => JSON.parse(await readFile(path, 'utf8'))

const { metafile } = await build({
  absWorkingDir: root,
  entryPoints: ['extension', 'server'].map((name) => resolve(extension, 'src', `${name}.ts`)),
  bundle: true,
  format: 'cjs',
  outExtension: { '.js': '.cjs' },
  platform: 'node',
  alias: { '@language': src },
  minifyWhitespace: true,
  target: 'node22',
  outdir,
  external: ['vscode'],
  legalComments: 'inline',
  nodePaths: [resolve(root, 'node_modules')],
  metafile: true,
  plugins: [
    {
      name: 'authored-koma-source',
      setup(plugin) {
        // css-tree's CJS entry uses static JSON requires that can be bundled.
        plugin.onResolve({ filter: /^css-tree(?:\/.*)?$/ }, ({ path }) => ({
          path: require.resolve(path, { paths: [root] }),
        }))
        plugin.onResolve({ filter: /\.(?:koma|txt)\?raw$/ }, ({ path, resolveDir }) => ({
          path: relative(root, resolve(resolveDir, path.slice(0, -4))).replaceAll('\\', '/'),
          namespace: 'authored-koma-source',
        }))
        plugin.onLoad({ filter: /.*/, namespace: 'authored-koma-source' }, async ({ path }) => {
          const file = resolve(root, path)
          assertSourceBoundary(file, language, extension)
          return { contents: await readFile(file, 'utf8'), loader: 'text' }
        })
      },
    },
  ],
})

for (const output of Object.values(metafile.outputs)) {
  for (const { path, external } of output.imports) {
    if (external && path !== 'vscode' && !isBuiltin(path))
      throw new Error(`Unexpected runtime dependency: ${path}`)
  }
}

const permissive = new Set([
  'Apache-2.0',
  'BSD-2-Clause',
  'BSD-3-Clause',
  'CC0-1.0',
  'ISC',
  'MIT',
  '(MIT AND Zlib)',
])
const packages = new Map()
for (const input of Object.keys(metafile.inputs)) {
  if (!input.startsWith('authored-koma-source:'))
    assertSourceBoundary(resolve(root, input), language, extension)
  const match = /^(.*\bnode_modules\/((?:@[^/]+\/)?[^/]+))\//.exec(input)
  if (!match) continue
  const [, path, name] = match
  if (name === 'playwright' || name.startsWith('playwright-') || name.startsWith('@komalang/'))
    throw new Error(`Out-of-scope dependency: ${name}`)
  const dir = resolve(root, path)
  if (packages.has(dir)) continue
  const pkg = await json(resolve(dir, 'package.json'))
  const jszipMit =
    name === 'jszip' && pkg.version === '3.10.2' && pkg.license === '(MIT OR GPL-3.0-or-later)'
  if (!jszipMit && !permissive.has(pkg.license))
    throw new Error(`Review the license of ${name}: ${pkg.license}`)
  const files = (await readdir(dir))
    .filter((file) => /^(?:licenses?|licence|notice|copying)(?:\..+)?$/i.test(file))
    .sort()
  const text = await Promise.all(
    files.map(async (file) => {
      const notice = await readFile(resolve(dir, file), 'utf8')
      const content =
        jszipMit && file === 'LICENSE.markdown'
          ? notice.split('GPL version 3')[0].trim()
          : notice.trim()
      return `${file}\n${content}`
    }),
  )
  if (name === 'isarray' && pkg.version === '1.0.0' && !files.length) {
    const readme = await readFile(resolve(dir, 'README.md'), 'utf8')
    const license = /^## License\n+([\s\S]+)$/m.exec(readme)?.[1]
    if (license) text.push(`README.md (License section)\n${license.trim()}`)
  }
  if (!text.length) throw new Error(`No license or notice found for ${name}`)
  packages.set(
    dir,
    pkg.name +
      '@' +
      pkg.version +
      ' (' +
      (jszipMit ? 'MIT option' : pkg.license) +
      ')\n\n' +
      text.join('\n\n'),
  )
}

await mkdir(outdir, { recursive: true })
await copyFile(resolve(root, 'packages/koma/LICENSE'), resolve(extension, 'LICENSE'))
await writeFile(
  resolve(extension, 'THIRD-PARTY-NOTICES.txt'),
  `${[
    'Third-party software bundled with Koma, identified from the two extension bundles.',
    ...[...new Set(packages.values())].sort(),
  ].join('\n\n---\n\n')}\n`,
)
const { build: viteBuild } = await import(
  pathToFileURL(require.resolve('vite', { paths: [root] })).href
)
const { default: solid } = await import(
  pathToFileURL(require.resolve('vite-plugin-solid', { paths: [root] })).href
)
const preview = resolve(outdir, 'preview')
await viteBuild({
  configFile: false,
  root: extension,
  publicDir: false,
  resolve: { alias: { '@language': src } },
  plugins: [
    solid(),
    {
      name: 'verify-preview-source-boundary',
      generateBundle() {
        let renderer = false
        for (const id of this.getModuleIds()) {
          if (!isAbsolute(id)) continue
          const local = id.split('?')[0]
          assertSourceBoundary(local, language, extension)
          renderer ||= local === resolve(src, 'render/slide.ts')
        }
        if (!renderer) throw Error('The reviewed renderer is missing from the preview bundle')
        console.log(`Preview uses packages/koma/src/render/slide.ts at ${language.sha}`)
      },
    },
  ],
  build: {
    emptyOutDir: true,
    outDir: preview,
    lib: {
      entry: resolve(extension, 'src/preview.ts'),
      formats: ['es'],
      fileName: () => 'preview.js',
      cssFileName: 'preview',
    },
    rollupOptions: { output: { codeSplitting: false } },
  },
})
const { textFontAssets, PUBLIC_FONT_ROLES } = await import(
  pathToFileURL(resolve(root, 'scripts/text-font-assets.mjs')).href
)
const fonts = textFontAssets(root, PUBLIC_FONT_ROLES)
for (const file of fonts.files) {
  const target = resolve(preview, file.fileName)
  await mkdir(dirname(target), { recursive: true })
  await writeFile(target, file.source)
}
const rendererNotices = await readFile(resolve(root, 'packages/koma/notices.txt'), 'utf8')
const noticePath = resolve(extension, 'THIRD-PARTY-NOTICES.txt')
const originalNotices = await readFile(noticePath, 'utf8')
await writeFile(
  noticePath,
  originalNotices +
    '\n--- Preview renderer notices from the Koma language source ---\n' +
    rendererNotices,
)

const manifest = await json(resolve(extension, 'package.json'))
const commit = execFileSync('git', ['rev-parse', 'HEAD'], {
  cwd: extension,
  encoding: 'utf8',
}).trim()
await writeFile(
  resolve(outdir, 'build-info.json'),
  `${JSON.stringify(
    {
      extension: `${manifest.publisher}.${manifest.name}`,
      version: manifest.version,
      channel: manifest.preview ? 'preview' : 'stable',
      commit,
      languageCommit: language.sha,
      languageLayout: language.layout,
    },
    null,
    2,
  )}\n`,
)
