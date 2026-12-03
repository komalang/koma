import * as css from 'css-tree'
import { parseKomaCss } from '../../lang/css/css-syntax'
import { loadsOf } from '../themes/theme-css'

export const UNVERIFIED_PACKAGE_FONT =
  'Font redistribution and required notices have not been verified for this package'

/** Package admission only: rendering a local theme is not redistribution approval. */
export function assertPackageCssFonts(source: string): void {
  const embedded = (value: string) => {
    let url: URL
    try {
      url = new URL(value.trim(), 'https://package.invalid/')
    } catch {
      throw Error('Cannot verify package CSS resource URL')
    }
    if (url.protocol !== 'data:') return
    const comma = url.pathname.indexOf(',')
    const media = url.pathname.slice(0, comma).split(';')[0]?.trim().toLowerCase() ?? ''
    if (comma < 0 || !/^image\/[a-z0-9!#$&^_.+-]+$/.test(media))
      throw Error(`${UNVERIFIED_PACKAGE_FONT}: unsupported embedded resource type`)
  }
  const tree = parseKomaCss(source, {
    parseCustomProperty: true,
    onParseError: () => {
      throw Error('Cannot verify package CSS font sources')
    },
  })
  css.walk(tree, (node) => {
    if (node.type === 'Raw') throw Error('Cannot verify package CSS font sources')
    if (
      node.type === 'Atrule' &&
      css.ident.decode(node.name).toLowerCase() === 'font-face' &&
      node.block
    )
      css.walk(node.block, (child) => {
        if (
          child.type === 'Declaration' &&
          css.ident.decode(child.property).toLowerCase() === 'src'
        )
          // Every source here denotes a font, regardless of its MIME, URL, local() or var().
          throw Error(UNVERIFIED_PACKAGE_FONT)
      })
    if (
      node.type === 'Atrule' &&
      css.ident.decode(node.name).toLowerCase() === 'import' &&
      node.prelude
    )
      css.walk(node.prelude, (child) => {
        if (child.type === 'String') embedded(child.value)
      })
    if (node.type === 'Function' && css.ident.decode(node.name).toLowerCase() === 'url')
      throw Error('Cannot verify escaped package CSS resource URL')
    if (node.type === 'Url') embedded(node.value)
    if (node.type !== 'Declaration') return
    // loadsOf also recognizes strings consumed by image-set and related image functions.
    for (const load of loadsOf(node)) if (load.type === 'String') embedded(load.value)
  })
}
