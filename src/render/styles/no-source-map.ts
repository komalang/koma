/**
 * Stands in for `source-map-js`'s generator in the app's build (vite.config.ts). css-tree brings
 * it for `generate(ast, { sourceMap: true })`, which nothing here asks for, so the 12 kB of it
 * stay out of the app's first script. Asking for a source map fails loudly rather than quietly.
 */
export class SourceMapGenerator {
  constructor() {
    throw Error('CSS source maps are not part of this build')
  }
}
