/** The fonts a bundled MathJax math font package draws its glyphs from, with their licences. */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

/** Each package's source font, as the copyright its own font files carry says. */
const SOURCES = {
  '@mathjax/mathjax-newcm-font': {
    font: 'New Computer Modern Math (Book)',
    copyright: '(C) 2019-2021 Antonis Tsolomitis.',
    licence: 'GUST Font License 1.0 (LaTeX Project Public License 1.3c or later)',
    licenceFile: 'GUST-FONT-LICENSE.txt',
    licenceText: 'This is version 1.0, dated 22 June 2009, of the GUST Font License.',
    source: 'https://ctan.org/pkg/newcomputermodern',
    note: 'Converted to MathJax glyph data by MathJax, Inc. Its Devanagari range, which the upstream package licenses under GPL-3.0-or-later with a font exception, is not bundled.',
  },
}

/** The notice for each source font, with its licence's full text. */
export function mathFontSources(root, packages) {
  return Object.entries(SOURCES).map(([name, source]) => {
    if (![...packages].some((pkg) => pkg.name === name))
      throw new Error(`Math font source for a package not bundled: ${name}`)
    const text = readFileSync(join(root, 'scripts/math-font-licences', source.licenceFile), 'utf8')
    if (!text.includes(source.licenceText)) throw new Error(`Missing licence text: ${name}`)
    return [
      `${source.font}, the glyphs of ${name} (${source.licence})`,
      source.copyright,
      `Source: ${source.source}`,
      source.note,
      '',
      text.trim(),
    ].join('\n')
  })
}
