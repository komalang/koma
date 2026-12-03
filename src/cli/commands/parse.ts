/** `koma parse` (CLI-011): the Koma AST of a source. */
import { inspect } from 'unist-util-inspect'
import { AST_VERSION } from '../../core/lang/ast/tree'
import { parseKoma } from '../../core/lang/parser'
import { type Env, type Loaded, load } from './common'

/**
 * Leaves out each node's `data`: the parser's own records, outside the promise (KAST-001), so
 * the JSON holds exactly what `koma-parse-v1.schema.json` describes and nothing to depend on.
 */
function promised(this: unknown, key: string, value: unknown) {
  const node = this as { type?: unknown }
  return key === 'data' && typeof node.type === 'string' ? undefined : value
}

/** CLI-011: the Koma AST of a source, as JSON (KAST-004) or as people read a unist tree. */
export function parse(env: Env, file: string, json: boolean, packageSource?: Loaded) {
  const { version, text } = packageSource ?? load(env, file)
  const tree = parseKoma(text)
  if (json)
    env.stdout(
      `${JSON.stringify({ file, digest: version, astVersion: AST_VERSION, tree }, promised)}\n`,
    )
  else env.stdout(`${inspect(tree, { color: false })}\n`)
  return 0
}
