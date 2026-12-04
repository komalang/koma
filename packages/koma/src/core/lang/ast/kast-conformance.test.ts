import { readFileSync } from 'node:fs'
import ts from 'typescript'
import { describe, expect, it } from 'vitest'
import { COMMON, decks, SPEC, spec, treeProblems } from './kast-conformance.test-util'

const TREE = 'packages/koma/src/core/lang/ast/tree.ts'

interface CodeNode {
  fields: Set<string>
  data: Set<string>
  kinds: Set<string>
}

/** Each node type in tree.ts with its own fields, `data` keys and string `kind` values. */
function readCode(file = TREE) {
  const program = ts.createProgram([file], {
    strict: true,
    exactOptionalPropertyTypes: true,
    module: ts.ModuleKind.ESNext,
    moduleResolution: ts.ModuleResolutionKind.Bundler,
    target: ts.ScriptTarget.ES2023,
    skipLibCheck: true,
    noEmit: true,
    types: [],
  })
  const checker = program.getTypeChecker()
  const source = program.getSourceFile(file)
  const module = source && checker.getSymbolAtLocation(source)
  const union = module && checker.getExportsOfModule(module).find((s) => s.name === 'AstNode')
  if (!union) throw Error(`${file} exports no AstNode`)
  const declared = checker.getDeclaredTypeOfSymbol(union)
  const members = declared.isUnion() ? declared.types : [declared]
  const nodes = new Map<string, CodeNode>()
  const literals = (type: ts.Type): string[] => {
    const parts = type.isUnion() ? type.types : [type]
    return parts.map((part) => {
      if (!part.isStringLiteral()) throw Error(`A kind typed ${checker.typeToString(type)}`)
      return part.value
    })
  }
  for (const member of members) {
    const typeSymbol = member.getProperty('type')
    const [name] = typeSymbol ? literals(checker.getTypeOfSymbol(typeSymbol)) : []
    if (!name)
      throw Error(`An AstNode member without a literal type: ${checker.typeToString(member)}`)
    const node = nodes.get(name) ?? { fields: new Set(), data: new Set(), kinds: new Set() }
    for (const property of checker.getPropertiesOfType(member)) {
      const type = checker.getTypeOfSymbol(property)
      if (property.name === 'data')
        for (const key of checker.getPropertiesOfType(checker.getNonNullableType(type)))
          node.data.add(`data.${key.name}`)
      else if (!COMMON.has(property.name)) node.fields.add(property.name)
      if (property.name === 'kind')
        for (const kind of literals(checker.getNonNullableType(type))) node.kinds.add(kind)
    }
    nodes.set(name, node)
  }
  return nodes
}

const code = readCode()

describe('KAST-001: the spec tables and tree.ts promise the same tree', () => {
  it('lists the same node types', () => {
    expect([...spec.nodes.keys()].sort()).toEqual([...code.keys()].sort())
  })

  it.each([...code])('%s has the promised fields, and only those', (type, node) => {
    const row = spec.nodes.get(type)
    expect(row, `${type} is missing from KAST-001`).toBeDefined()
    if (!row) return
    expect([...row.fields].sort()).toEqual([...node.fields].sort())
    expect(row.parent).toBe(node.fields.has('children'))
    expect(row.parent).toBe(!node.fields.has('value'))
  })

  it.each([...code])('%s keeps its internal values out of the promise', (type, node) => {
    const row = spec.nodes.get(type)
    if (!row) return
    expect([...row.internal].sort()).toEqual([...node.data].sort())
    for (const field of row.fields) expect(field).not.toMatch(/^data\b/)
    for (const field of row.internal) expect(field).toMatch(/^data\./)
  })

  it('lists exactly the source line kinds tree.ts allows', () => {
    expect([...spec.kinds].sort()).toEqual([...(code.get('sourceLine')?.kinds ?? [])].sort())
  })

  it('names each tag token kind on its row', () => {
    const row = readFileSync(SPEC, 'utf8')
      .split('\n')
      .find((line) => line.trim().startsWith('| `tagToken`'))
    for (const kind of code.get('tagToken')?.kinds ?? []) expect(row).toContain(`\`${kind}\``)
  })
})

// The language's own decks; KomaDocs' samples and the language site's are checked on its side
// (packages/koma/src/cli/repository-decks.test.ts).
describe("KAST-001: real trees in the language's examples stay inside the promised shape", () => {
  const sources: [string, string][] = decks('examples').map((path) => [
    path,
    readFileSync(path, 'utf8'),
  ])

  it('finds decks to read', () => {
    expect(sources.length).toBeGreaterThan(50)
  })

  it.each(sources)('%s', (_, source) => {
    expect(treeProblems(source).problems).toEqual([])
  })
})

describe('KAST-001: every listed source line kind occurs', () => {
  it('every listed source line kind occurs in a parse', () => {
    const source = [
      '===',
      'title: Fictional',
      'nested:',
      '  - item',
      '',
      '# a comment',
      '===',
      '',
      '[box x=1',
      '  y=2:',
      '  Body',
      ']',
      '[math:',
      '  x^2',
      ']',
      '```',
      'code',
      '```',
      '"""',
      'Notes',
      '"""',
      '::: x=5% y=5%',
      'Memo',
      ':::',
      'loose text',
      '---',
      'layout: section',
      '---',
      '::: later',
      ':::',
      '+++',
      '',
      'more text',
    ].join('\n')
    const { problems, kinds } = treeProblems(source)
    expect(problems).toEqual([])
    expect([...kinds].sort()).toEqual([...spec.kinds].sort())
  })
})
