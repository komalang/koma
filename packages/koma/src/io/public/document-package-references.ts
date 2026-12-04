import { deckCssFiles } from '../../core/lang/css/deck-css'
import { readWritten } from '../../core/lang/text'
import { text, walk } from '../../core/lang/tree'
import { buildDeck } from '../../core/model/deck'
import { folderPath } from '../../core/model/resources/folder-path'
import { pdfPage } from '../../core/model/resources/pdf'
import { tableReferences } from '../../core/model/resources/table-resources'
import { isBuiltInTheme } from '../../core/model/themes/theme'
import { assetType } from './document-assets'
import { komaDocCssResources } from './komadoc-css'
export function documentPackageReferences(
  source: string,
  refuse: (message: string) => Error = (message) => new Error(message),
) {
  const deck = buildDeck(source, undefined)
  const requestedTheme = deck.frontmatter.theme?.trim()
  if (requestedTheme && !isBuiltInTheme(requestedTheme) && !deck.themeFolder)
    throw refuse('The theme reference cannot be included in a complete package')
  const references = new Map<string, { path: string; page?: number }>()
  walk(readWritten(source).tree, (node) => {
    if (node.head !== 'img') return undefined
    const src = text(node, 'src') ?? '',
      path = folderPath(src),
      pdf = pdfPage(src)
    if (!path || (assetType(path) === 'application/pdf' && !pdf))
      throw refuse(
        `An image dependency cannot be included in a complete package: ${src.trim() ? src : 'an empty path'}`,
      )
    references.set(src, { path, ...(pdf ? { page: pdf.page } : {}) })
    return undefined
  })
  for (const ref of komaDocCssResources(source)) references.set(ref.path, { path: ref.path })
  const tableRefs = tableReferences(readWritten(source).tree)
  const refused = tableRefs.find((ref) => ref.error)
  if (refused)
    throw refuse(
      `A CSV dependency cannot be packaged: the [table]${refused.line === undefined ? '' : ` on line ${refused.line}`} (${refused.error})`,
    )
  const tables = [...new Set(tableRefs.flatMap((ref) => (ref.path ? [ref.path] : [])))]
  // The style sheets the deck's `css:` names travel with it (LANG-002); the pictures they use are
  // added once their text is read.
  const styles = deckCssFiles(source)
  return { references: [...references.values()], tables, styles, themeFolder: deck.themeFolder }
}
