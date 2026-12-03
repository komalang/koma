/** Passes over a parsed style sheet that Koma's CSS compiler makes before it scopes the rules. */
import * as csstree from 'css-tree'
import { MIRRORED_PROPERTIES } from '../../lang/css/element-style'

/**
 * Each `text-spacing-trim` is followed by the same value under the custom property the stand-in for
 * a bracket at a paragraph's edge reads (THM-020): a browser that does not know the value drops the
 * declaration, and the custom property keeps what the cascade would have given. Each
 * `list-style-type` is followed likewise by the one the lists inside read (THM-008).
 */
export function mirrorDeclarations(sheet: csstree.CssNode) {
  csstree.walk(sheet, {
    visit: 'Declaration',
    enter(node, item, list) {
      const property = MIRRORED_PROPERTIES.get(node.property.toLowerCase())
      if (!list || !property) return
      const mirror = csstree.parse(
        `${property}:${csstree.generate(node.value)}${node.important ? '!important' : ''}`,
        { context: 'declaration', parseCustomProperty: true },
      )
      list.insert(list.createItem(mirror), item.next)
    },
  })
}

/** Text the CSS parser kept unread between rules or declarations, left out (THM-005). */
export function leaveOutUnread(sheet: csstree.CssNode) {
  csstree.walk(sheet, {
    enter(
      this: csstree.WalkContext,
      node: csstree.CssNode,
      item: csstree.ListItem<csstree.CssNode>,
      list: csstree.List<csstree.CssNode>,
    ) {
      if (!list || this.declaration || node.type !== 'Raw') return
      list.remove(item)
      return csstree.walk.skip
    },
  })
}
