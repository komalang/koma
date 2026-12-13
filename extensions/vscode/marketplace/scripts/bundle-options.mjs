import { readFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { relative, resolve } from 'node:path'
import { assertSourceBoundary } from './language-source.mjs'

const require = createRequire(import.meta.url)

/** esbuild options for Node bundles of extension sources against the reviewed language source. */
export function nodeBundleOptions(language, extension) {
  const { root, src } = language
  return {
    absWorkingDir: root,
    bundle: true,
    format: 'cjs',
    outExtension: { '.js': '.cjs' },
    platform: 'node',
    alias: { '@language': src },
    target: 'node22',
    external: ['vscode'],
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
  }
}
