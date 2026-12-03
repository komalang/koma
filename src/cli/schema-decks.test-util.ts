import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { AST_VERSION } from '../core/lang/ast/tree'
import { type Schema, validate } from './json-schema.test-util'
import { run } from './koma'
import { env } from './koma.test-util'

const PARSE: Schema = JSON.parse(
  readFileSync(join('packages/koma/schemas', `koma-parse-v${AST_VERSION}.schema.json`), 'utf8'),
)

/** Every deck under `dir`, as KAST-001's conformance reads them. */
export const schemaDecks = (dir: string): string[] =>
  readdirSync(dir).flatMap((name) => {
    const path = join(dir, name)
    return statSync(path).isDirectory() ? schemaDecks(path) : name.endsWith('.koma') ? [path] : []
  })

/** CLI-021: where `koma parse --json` of a deck strays from its schema; nothing is expected. */
export async function parseSchemaProblems(path: string): Promise<string[]> {
  const t = env({ [path]: readFileSync(path, 'utf8') })
  const code = await run(['parse', path, '--json'], t.e)
  if (code !== 0) return [`koma parse --json exited ${code}`]
  return validate(PARSE, JSON.parse(t.out()))
}
