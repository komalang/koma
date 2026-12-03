import { cssSourceOffset, readDeckCss } from '../../core/lang/css/deck-css'
import { documentCssImages } from '../../core/model/resources/document-css-images'
import { assertPackageCssFonts } from '../../core/model/resources/package-fonts'

export interface CssResourceReference {
  readonly path: string
  readonly from: number
  readonly to: number
}
/** Inspect only the deck's written CSS (`css:`); ranges refer to the original document's text. */
export function komaDocCssResources(source: string): CssResourceReference[] {
  const references: CssResourceReference[] = []
  const blocks: string[] = []
  for (const piece of readDeckCss(source).pieces) {
    if (piece.kind !== 'inline') continue
    assertPackageCssFonts(piece.css)
    blocks.push(piece.css)
    for (const ref of documentCssImages(piece.css)) {
      const from = cssSourceOffset(piece, ref.from)
      const to = cssSourceOffset(piece, ref.to)
      if (from === undefined || to === undefined)
        throw Error('A CSS resource cannot be located in the document')
      references.push({ ...ref, from, to })
    }
  }
  if (references.length) documentCssImages(blocks.join('\n'))
  return references
}

/** The pictures a style sheet the deck names by path uses; ranges refer to the sheet's text. */
export function komaDocCssFileResources(css: string): CssResourceReference[] {
  assertPackageCssFonts(css)
  return documentCssImages(css)
}
