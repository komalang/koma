import * as css from 'css-tree'
import { parseKomaCss } from '../../lang/css/css-syntax'
import { assetPath } from './resource-path'

export interface DocumentCssImage {
  path: string
  from: number
  to: number
}
/** CSS blocks are relative to their document, never to a browser URL or another CSS file. */
export function documentCssImagePath(value: string): string {
  if (value !== value.trim()) throw Error('Ambiguous CSS resource path')
  const path = value.replace(/^(?:\.\/)+/, '')
  assetPath(path)
  if (!/\.(png|svg)$/i.test(path)) throw Error('Only local PNG/SVG CSS images are supported')
  return path
}
/** One shared admission rule for package collection and actual slide rendering. */
export function documentCssImages(source: string): DocumentCssImage[] {
  const tree = parseKomaCss(source, {
    positions: true,
    parseCustomProperty: true,
    onParseError: () => {
      throw Error('Cannot inspect incomplete CSS resource dependencies')
    },
  })
  const found: DocumentCssImage[] = []
  const functions: string[] = []
  let keyframes = false
  css.walk(tree, {
    enter(this: css.WalkContext, node: css.CssNode) {
      if (node.type === 'Atrule' && /^(?:-webkit-)?keyframes$/i.test(css.ident.decode(node.name)))
        keyframes = true
      if (node.type === 'Raw') throw Error('Cannot inspect CSS resource dependencies')
      if (
        node.type === 'Atrule' &&
        ['import', 'namespace', 'font-face'].includes(css.ident.decode(node.name).toLowerCase())
      )
        throw Error('Unsupported CSS resource dependency')
      if (node.type === 'Function') {
        const name = css.ident.decode(node.name).toLowerCase()
        if (
          ['image-set', '-webkit-image-set', 'image', 'cross-fade', 'src', 'local', 'url'].includes(
            name,
          )
        )
          throw Error('Unsupported CSS resource dependency')
        functions.push(name)
      }
      if (node.type !== 'Url') return
      const property = this.declaration && css.ident.decode(this.declaration.property).toLowerCase()
      if (functions.length || !property || !['background', 'background-image'].includes(property))
        throw Error('Unsupported CSS image declaration')
      if (!node.loc) throw Error('Cannot locate CSS resource')
      if (!source.slice(node.loc.start.offset, node.loc.end.offset).trimEnd().endsWith(')'))
        throw Error('Incomplete CSS resource URL')
      found.push({
        path: documentCssImagePath(node.value),
        from: node.loc.start.offset,
        to: node.loc.end.offset,
      })
    },
    leave(node: css.CssNode) {
      if (node.type === 'Function') functions.pop()
    },
  })
  if (keyframes && found.length) throw Error('CSS images with keyframes are not yet supported')
  return found
}
