import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { parseKoma } from '../parser'
import { type AstNode, walkAst } from './tree'

/**
 * Shared by the KAST-001 conformance tests (the language's decks, kast-conformance.test.ts, and
 * KomaDocs' own, src/app/testing/repository-decks.test.ts). KAST-001 promises the tree's shape: its tables in docs/spec/koma-ast.md and the types in
 * tree.ts must say the same thing, and real parses must stay inside it. `type` and `position`
 * are on every node (KAST-002); `data` is internal and listed in its own column.
 */

interface SpecRow {
  parent: boolean
  fields: Set<string>
  internal: Set<string>
}

export const SPEC = 'docs/spec/koma-ast.md'
export const COMMON = new Set(['type', 'position', 'data'])

/** Cells of a Markdown table row, without the outer pipes. */
const cells = (line: string) =>
  line
    .trim()
    .replace(/^\||\|$/g, '')
    .split('|')
    .map((cell) => cell.trim())

/** The backticked names of a cell, excluding explanatory parentheses. */
function names(cell: string): string[] {
  let outer = ''
  let depth = 0
  for (const char of cell) {
    if (char === '(') depth++
    else if (char === ')') depth--
    else if (depth === 0) outer += char
  }
  return [...outer.matchAll(/`([^`]+)`/g)].map((m) => m[1] ?? '')
}

/** The tables of KAST-001, by their first column's header. */
function specTables(text: string): Map<string, string[][]> {
  const start = text.indexOf('- **KAST-001')
  const end = text.indexOf('- **KAST-002')
  if (start < 0 || end < start) throw Error(`${SPEC} has no KAST-001 item`)
  const tables = new Map<string, string[][]>()
  let rows: string[][] | undefined
  for (const line of text.slice(start, end).split('\n')) {
    if (!line.trim().startsWith('|')) {
      rows = undefined
      continue
    }
    const row = cells(line)
    if (!rows) {
      rows = []
      tables.set(row[0] ?? '', rows)
    } else if (!/^-+$/.test(row[0] ?? '')) rows.push(row)
  }
  return tables
}

export function readSpec(text = readFileSync(SPEC, 'utf8')) {
  const tables = specTables(text)
  const nodeTable = tables.get('`type`')
  const kindTable = tables.get('`kind`')
  if (!nodeTable || !kindTable) throw Error(`${SPEC}: KAST-001 needs its node and kind tables`)
  const nodes = new Map<string, SpecRow>()
  for (const [type = '', parent = '', fields = '', internal = ''] of nodeTable) {
    const [name] = names(type)
    if (!name) throw Error(`${SPEC}: a KAST-001 row without a type: ${type}`)
    nodes.set(name, {
      parent: parent === 'yes',
      fields: new Set(names(fields)),
      internal: new Set(names(internal)),
    })
  }
  const kinds = new Set(kindTable.map(([kind = '']) => names(kind)[0] ?? ''))
  return { nodes, kinds }
}

/** Every deck and sample shipped with the repository. */
export const decks = (dir: string): string[] =>
  readdirSync(dir).flatMap((name) => {
    const path = join(dir, name)
    return statSync(path).isDirectory() ? decks(path) : name.endsWith('.koma') ? [path] : []
  })

export const spec = readSpec()

/**
 * What in a parse of `source` falls outside its row of KAST-001, and the source line kinds it
 * saw. Every deck's parse must say nothing.
 */
export function treeProblems(source: string) {
  const problems: string[] = []
  const kinds = new Set<string>()
  for (const node of walkAst(parseKoma(source)) as Iterable<AstNode>) {
    const row = spec.nodes.get(node.type)
    if (!row) {
      problems.push(`${node.type} is missing from KAST-001`)
      continue
    }
    for (const key of Object.keys(node))
      if (!COMMON.has(key) && !row.fields.has(key)) problems.push(`${node.type}.${key}`)
    for (const key of Object.keys(node.data ?? {}))
      if (!row.internal.has(`data.${key}`)) problems.push(`${node.type}.data.${key}`)
    if (node.type === 'sourceLine') {
      if (!spec.kinds.has(node.kind)) problems.push(`sourceLine kind ${node.kind}`)
      kinds.add(node.kind)
    }
  }
  return { problems, kinds }
}
