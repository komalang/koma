import * as csstree from 'css-tree'
import { parseKomaCss } from '../../core/lang/css/css-syntax'

/**
 * Scope statically named keyframes across a complete set of CSS sources.
 * A caller must include every applicable source in the set. Dynamic animation
 * names remain unresolved and are reported instead of being silently rewritten.
 */
export function scopeKeyframes(sources: readonly string[], scope: string) {
  const problems: string[] = []
  if (!/^[a-zA-Z0-9_-]+$/.test(scope)) return { css: [], problems: ['Invalid keyframe scope'] }
  const sheets: csstree.CssNode[] = []
  for (const source of sources) {
    try {
      sheets.push(parseKomaCss(source, { onParseError: (error) => problems.push(error.message) }))
    } catch (error) {
      problems.push(error instanceof Error ? error.message : String(error))
    }
  }
  if (problems.length) return { css: [], problems }
  const names = new Map<string, string>()
  for (const sheet of sheets)
    csstree.walk(sheet, {
      visit: 'Atrule',
      enter(node) {
        if (!/^(?:-webkit-)?keyframes$/i.test(csstree.ident.decode(node.name))) return
        const prelude = node.prelude
        const first = prelude?.type === 'AtrulePrelude' ? prelude.children.first : undefined
        if (first?.type !== 'Identifier') {
          problems.push('Unsupported keyframe name')
          return
        }
        const original = csstree.ident.decode(first.name)
        if (/^(?:none|initial|inherit|unset|revert|revert-layer)$/i.test(original)) {
          problems.push(`Unsupported keyframe name: ${original}`)
          return
        }
        const unique = `koma-${scope}-${[...original].map((c) => c.codePointAt(0)?.toString(16)).join('-')}`
        names.set(original, unique)
        first.name = unique
      },
    })
  for (const sheet of sheets)
    csstree.walk(sheet, {
      visit: 'Declaration',
      enter(node) {
        const property = csstree.ident.decode(node.property)
        if (!/^(?:-webkit-)?animation(?:-name)?$/i.test(property)) return
        const dynamic = csstree.find(
          node.value,
          (part) =>
            part.type === 'Function' && /^(?:var|env|attr)$/i.test(csstree.ident.decode(part.name)),
        )
        if (dynamic) problems.push('Dynamic animation names need a shared resolver')
        if (csstree.find(node.value, (part) => part.type === 'String'))
          problems.push('String animation names are not supported by the scoped resolver yet')
        if (node.value.type !== 'Value') {
          problems.push('Unsupported animation value')
          return
        }
        node.value.children.forEach((part) => {
          if (part.type !== 'Identifier') return
          const original = csstree.ident.decode(part.name)
          const replacement = names.get(original)
          if (!replacement) return
          // These are ambiguous in the shorthand; never rewrite a timing,
          // direction, fill or play-state keyword as if it were a name.
          if (
            /^(?:-webkit-)?animation$/i.test(property) &&
            /^(?:ease|ease-in|ease-out|ease-in-out|linear|step-start|step-end|infinite|normal|reverse|alternate|alternate-reverse|forwards|backwards|both|running|paused)$/i.test(
              original,
            )
          ) {
            problems.push(`Ambiguous animation shorthand: ${original}`)
            return
          }
          part.name = replacement
        })
      },
    })
  return { css: problems.length ? [] : sheets.map((sheet) => csstree.generate(sheet)), problems }
}
