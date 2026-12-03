/** Pinned local SVG ranges; never resolve an arbitrary font URL or extension. */
import { MathJaxFiraFont } from '@mathjax/mathjax-fira-font/js/svg.js'
import type { DynamicFile } from '@mathjax/src/js/output/common/FontData.js'

const ranges: Record<string, () => Promise<unknown>> = {
  'accents-other': () => import('@mathjax/mathjax-fira-font/js/svg/dynamic/accents-other.js'),
  accents: () => import('@mathjax/mathjax-fira-font/js/svg/dynamic/accents.js'),
  arrows: () => import('@mathjax/mathjax-fira-font/js/svg/dynamic/arrows.js'),
  calligraphic: () => import('@mathjax/mathjax-fira-font/js/svg/dynamic/calligraphic.js'),
  cyrillic: () => import('@mathjax/mathjax-fira-font/js/svg/dynamic/cyrillic.js'),
  'double-struck': () => import('@mathjax/mathjax-fira-font/js/svg/dynamic/double-struck.js'),
  fraktur: () => import('@mathjax/mathjax-fira-font/js/svg/dynamic/fraktur.js'),
  greek: () => import('@mathjax/mathjax-fira-font/js/svg/dynamic/greek.js'),
  'latin-b': () => import('@mathjax/mathjax-fira-font/js/svg/dynamic/latin-b.js'),
  'latin-bi': () => import('@mathjax/mathjax-fira-font/js/svg/dynamic/latin-bi.js'),
  'latin-i': () => import('@mathjax/mathjax-fira-font/js/svg/dynamic/latin-i.js'),
  'latin-m': () => import('@mathjax/mathjax-fira-font/js/svg/dynamic/latin-m.js'),
  latin: () => import('@mathjax/mathjax-fira-font/js/svg/dynamic/latin.js'),
  'math-other': () => import('@mathjax/mathjax-fira-font/js/svg/dynamic/math-other.js'),
  monospace: () => import('@mathjax/mathjax-fira-font/js/svg/dynamic/monospace.js'),
  phonetics: () => import('@mathjax/mathjax-fira-font/js/svg/dynamic/phonetics.js'),
  'sans-serif': () => import('@mathjax/mathjax-fira-font/js/svg/dynamic/sans-serif.js'),
  script: () => import('@mathjax/mathjax-fira-font/js/svg/dynamic/script.js'),
  shapes: () => import('@mathjax/mathjax-fira-font/js/svg/dynamic/shapes.js'),
  stretchy: () => import('@mathjax/mathjax-fira-font/js/svg/dynamic/stretchy.js'),
  'symbols-other': () => import('@mathjax/mathjax-fira-font/js/svg/dynamic/symbols-other.js'),
  symbols: () => import('@mathjax/mathjax-fira-font/js/svg/dynamic/symbols.js'),
  'up-int': () => import('@mathjax/mathjax-fira-font/js/svg/dynamic/up-int.js'),
  variants: () => import('@mathjax/mathjax-fira-font/js/svg/dynamic/variants.js'),
}

export class LocalFiraFont extends MathJaxFiraFont {
  override async loadDynamicFile(dynamic: DynamicFile): Promise<void> {
    const load = Object.hasOwn(ranges, dynamic.file) && ranges[dynamic.file]
    if (dynamic.extension || !load) throw new Error('Unsupported math font range')
    await load()
    dynamic.setup(this)
  }
}
