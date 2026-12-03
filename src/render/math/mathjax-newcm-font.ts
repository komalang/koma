/** Fixed local font ranges: bundlers can include every dependency without a CDN loader. */
import { MathJaxNewcmFont } from '@mathjax/mathjax-newcm-font/js/svg.js'
import type { DynamicFile } from '@mathjax/src/js/output/common/FontData.js'

const ranges: Record<string, () => Promise<unknown>> = {
  PUA: () => import('@mathjax/mathjax-newcm-font/js/svg/dynamic/PUA.js'),
  'accents-b-i': () => import('@mathjax/mathjax-newcm-font/js/svg/dynamic/accents-b-i.js'),
  accents: () => import('@mathjax/mathjax-newcm-font/js/svg/dynamic/accents.js'),
  arabic: () => import('@mathjax/mathjax-newcm-font/js/svg/dynamic/arabic.js'),
  arrows: () => import('@mathjax/mathjax-newcm-font/js/svg/dynamic/arrows.js'),
  calligraphic: () => import('@mathjax/mathjax-newcm-font/js/svg/dynamic/calligraphic.js'),
  'double-struck': () => import('@mathjax/mathjax-newcm-font/js/svg/dynamic/double-struck.js'),
  fraktur: () => import('@mathjax/mathjax-newcm-font/js/svg/dynamic/fraktur.js'),
  'latin-b': () => import('@mathjax/mathjax-newcm-font/js/svg/dynamic/latin-b.js'),
  'latin-bi': () => import('@mathjax/mathjax-newcm-font/js/svg/dynamic/latin-bi.js'),
  'latin-i': () => import('@mathjax/mathjax-newcm-font/js/svg/dynamic/latin-i.js'),
  latin: () => import('@mathjax/mathjax-newcm-font/js/svg/dynamic/latin.js'),
  marrows: () => import('@mathjax/mathjax-newcm-font/js/svg/dynamic/marrows.js'),
  math: () => import('@mathjax/mathjax-newcm-font/js/svg/dynamic/math.js'),
  'monospace-ex': () => import('@mathjax/mathjax-newcm-font/js/svg/dynamic/monospace-ex.js'),
  'monospace-l': () => import('@mathjax/mathjax-newcm-font/js/svg/dynamic/monospace-l.js'),
  monospace: () => import('@mathjax/mathjax-newcm-font/js/svg/dynamic/monospace.js'),
  mshapes: () => import('@mathjax/mathjax-newcm-font/js/svg/dynamic/mshapes.js'),
  'sans-serif-b': () => import('@mathjax/mathjax-newcm-font/js/svg/dynamic/sans-serif-b.js'),
  'sans-serif-bi': () => import('@mathjax/mathjax-newcm-font/js/svg/dynamic/sans-serif-bi.js'),
  'sans-serif-ex': () => import('@mathjax/mathjax-newcm-font/js/svg/dynamic/sans-serif-ex.js'),
  'sans-serif-i': () => import('@mathjax/mathjax-newcm-font/js/svg/dynamic/sans-serif-i.js'),
  'sans-serif-r': () => import('@mathjax/mathjax-newcm-font/js/svg/dynamic/sans-serif-r.js'),
  'sans-serif': () => import('@mathjax/mathjax-newcm-font/js/svg/dynamic/sans-serif.js'),
  script: () => import('@mathjax/mathjax-newcm-font/js/svg/dynamic/script.js'),
  shapes: () => import('@mathjax/mathjax-newcm-font/js/svg/dynamic/shapes.js'),
  'symbols-b-i': () => import('@mathjax/mathjax-newcm-font/js/svg/dynamic/symbols-b-i.js'),
  symbols: () => import('@mathjax/mathjax-newcm-font/js/svg/dynamic/symbols.js'),
  variants: () => import('@mathjax/mathjax-newcm-font/js/svg/dynamic/variants.js'),
}

/**
 * Ranges left out of the bundle. Upstream licenses New Computer Modern's Devanagari under the
 * GPL, not the GUST Font License of the rest. The others are letters of scripts formulas do not
 * use, left out for size. Their letters are text this font lacks, so `\text{…}` draws them in
 * the font around the formula, as with any font (RND-003).
 */
const EXCLUDED_RANGES: ReadonlySet<string> = new Set([
  'devanagari',
  'braille',
  'braille-d',
  'cherokee',
  'cyrillic',
  'cyrillic-ss',
  'greek',
  'greek-ss',
  'hebrew',
  'phonetics',
  'phonetics-ss',
])
const excluded = (file: DynamicFile) => EXCLUDED_RANGES.has(file.file)

/** Reject unknown font locations rather than dynamically importing a caller's URL. */
export class LocalNewcmFont extends MathJaxNewcmFont {
  constructor(...args: ConstructorParameters<typeof MathJaxNewcmFont>) {
    super(...args)
    const left = new Set<unknown>(Object.values(MathJaxNewcmFont.dynamicFiles).filter(excluded))
    for (const variant of Object.values(this.variant)) {
      const chars = variant.chars as Record<string, unknown>
      for (const [n, char] of Object.entries(chars)) if (left.has(char)) delete chars[n]
    }
  }

  /** Every bundled range: the ones left out are not ranges of this font. */
  override loadDynamicFiles(): ReturnType<MathJaxNewcmFont['loadDynamicFiles']> {
    const files = Object.values(MathJaxNewcmFont.dynamicFiles).filter((file) => !excluded(file))
    for (const extension of MathJaxNewcmFont.dynamicExtensions.values())
      files.push(...Object.values(extension.files))
    return Promise.all(files.map((file) => this.loadDynamicFile(file)))
  }

  override async loadDynamicFile(dynamic: DynamicFile): Promise<void> {
    const load = Object.hasOwn(ranges, dynamic.file) && ranges[dynamic.file]
    if (dynamic.extension || !load) throw new Error('Unsupported math font range')
    await load()
    dynamic.setup(this)
  }
}
