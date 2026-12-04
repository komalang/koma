/** Source-owned names are checked only once the theme's definitions are available. */
import type { Finding } from '../core'
import { RESERVED } from '../parser/tag'
import { isNode, type Node, text } from '../tree'
import { type KomaTagDeclarations, type ResolvedKomaTags, resolveKomaTags } from './koma-tags'

// Every resolution starts with authored children, before footnote gathering or slot placement.
// A theme arriving, changing or disappearing must not reuse generated footer content.
const written = new WeakMap<Node, Node>()

/**
 * Puts back the written children of a deck resolved before, so a second resolution starts from
 * what was written; or keeps them for that, unless the deck is resolved this once.
 */
export function restoreWritten(root: Node, once = false): void {
  const original = written.get(root)
  if (original) {
    const restored = structuredClone(original)
    root.attrs = restored.attrs
    root.children = restored.children
  } else if (!once) written.set(root, structuredClone(root))
}

/** The tags a theme's declarations give, with Koma's own (LANG-006). */
export interface KnownTags {
  known: ReadonlySet<string>
  definitions: ResolvedKomaTags['tags']
}

export function knownTags(declarations?: KomaTagDeclarations): KnownTags {
  const definitions = resolveKomaTags(declarations ?? {}).tags
  return { known: new Set([...RESERVED, ...Object.keys(definitions)]), definitions }
}

/**
 * An element whose tag neither Koma nor the theme defines is said, and its content drawn as a
 * plain box with no place (LANG-006), as bare text is (LANG-008): its name and every attribute are
 * set aside, so it takes no slot, position, class or style. `[notes: …]` stays out of every page:
 * what it holds was written for the presenter (LANG-004). One page at a time, in place.
 */
export function resolvePageTags(page: Node, findings: Finding[], tags: KnownTags): void {
  const { known, definitions } = tags
  const visit = (holder: Node) => {
    const children = holder.children.filter((child) => {
      if (!isNode(child)) return true
      const name = text(child, 'name') ?? 'box'
      const unknown = child.src?.kind === 'element' && !known.has(name)
      delete child.unknownTag
      if (child.src?.kind === 'element' && !unknown) {
        const semantic = definitions[name]?.semantic
        if (semantic) child.komaSemantic = semantic
        else delete child.komaSemantic
      }
      if (unknown && child.src) {
        findings.push({
          level: 'error',
          code: 'unknown-tag',
          ...(child.line === undefined ? {} : { line: child.line }),
          detail: name,
          range: { from: child.src.from, to: child.src.to },
        })
        if (name === 'notes') return false
        child.attrs = []
        child.unknownTag = name
        delete child.komaSemantic
      }
      visit(child)
      return true
    })
    if (children.length !== holder.children.length) {
      holder.children = children
    }
  }
  delete page.unknownTag
  visit(page)
}
