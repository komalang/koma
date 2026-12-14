// The JSON Schemas @komalang/koma ships and komalang.org serves (CLI-021), checked against what
// the code really writes and reads.
import { createHash } from 'node:crypto'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { AST_VERSION } from '../core/lang/ast/tree'
import { parseKoma as parse } from '../core/lang/parser'
import { readThemeFolder } from '../core/model/themes/theme-folder'
import { KOMA_TEXT_TYPE, readKomaDoc, writeKomaDoc } from '../io/public/komadoc'
import { newKomaDocInfo, parseKomaDocInfo } from '../io/public/komadoc-info'
import { type Schema, unknownKeywords, validate } from './json-schema.test-util'
import { run } from './koma'
import { env } from './koma.test-util'
import { parseSchemaProblems, schemaDecks } from './schema-decks.test-util'

const DIR = 'packages/koma/schemas'
const schema = (name: string): Exclude<Schema, boolean> =>
  JSON.parse(readFileSync(join(DIR, `${name}.schema.json`), 'utf8'))
const PARSE = schema(`koma-parse-v${AST_VERSION}`)
const THEME = schema('koma-theme')
const INFO = schema('komadoc-info')

async function parsed(file: string, text: string) {
  const t = env({ [file]: text })
  expect(await run(['parse', file, '--json'], t.e)).toBe(0)
  return JSON.parse(t.out()) as { astVersion: number; tree: { children: unknown[] } }
}

// The language's own decks; KomaDocs' samples and the language site's are checked on its side
// (packages/koma/src/cli/repository-decks.test.ts).
describe("CLI-021: the language's decks parse into the published schema", () => {
  const paths = schemaDecks('examples')

  it('finds the decks and samples', () => {
    expect(paths.length).toBeGreaterThan(10)
  })

  // One test per deck: a folder of samples grows past a single test's time limit.
  for (const path of paths)
    it(`koma parse --json of ${path} fits its schema`, async () => {
      expect(await parseSchemaProblems(path), path).toEqual([])
    })
})

describe('CLI-021: the published JSON Schemas', () => {
  it('are draft 2020-12, name their komalang.org address, and use only checked keywords', () => {
    const files = readdirSync(DIR).sort()
    expect(files).toEqual([
      'koma-parse-v1.schema.json',
      'koma-theme.schema.json',
      'komadoc-info.schema.json',
    ])
    for (const file of files) {
      const own = JSON.parse(readFileSync(join(DIR, file), 'utf8'))
      expect(own.$schema).toBe('https://json-schema.org/draft/2020-12/schema')
      expect(own.$id).toBe(`https://komalang.org/schemas/${file}`)
      expect(own.title && own.description).toBeTruthy()
      expect(unknownKeywords(own)).toEqual([])
    }
  })

  it('names the node types of KAST-001, and only those', () => {
    const table = readFileSync('docs/spec/koma-ast.md', 'utf8')
      .split('\n')
      .flatMap((line) => line.match(/^\s*\| `(\w+)` \| (?:yes|no)\b/)?.[1] ?? [])
    const consts = new Set(
      JSON.stringify(PARSE.$defs)
        .match(/"type":\{"const":"\w+"\}/g)
        ?.map((match) => match.slice(17, -2)),
    )
    expect([...consts].sort()).toEqual([...new Set(table)].sort())
  })

  it('koma parse --json of unfinished and unusual source fits its schema', async () => {
    for (const source of [
      '',
      '﻿===\r\ntitle: Fictional talk\r\n===\r\n\r\n+++\r\n[title: Tide pools]\r\n',
      '+++\n---\nlayout: two\n---\n[box #a .note x=10% w=(1, 2, (3 4)) "free": Body]\n',
      '+++\n::: owner=river\nA memo\n:::\n"""\nNotes about otters\n',
      '+++\n[main:\n```\n[not an element]\n```\n$$\nx^2\n',
      '[[ unspoken\n+++\n[box: open',
    ]) {
      const output = await parsed('a.koma', source)
      expect(validate(PARSE, output), JSON.stringify(source)).toEqual([])
    }
  })

  it('refuses a tree outside the promise', async () => {
    const output = await parsed('a.koma', '+++\n[title: Kelp]\n')
    const page = output.tree.children[0] as Record<string, unknown>
    expect(validate(PARSE, { ...output, astVersion: 2 })).not.toEqual([])
    expect(validate(PARSE, { ...output, experimental: true })).not.toEqual([])
    expect(validate(PARSE, { ...output, digest: 'abc' })).not.toEqual([])
    for (const [from, to] of [
      ['"kind":"selector"', '"kind":"name"'],
      ['"column":1', '"column":0'],
      ['"tagName":"title"', '"tagName":7'],
    ] as const) {
      const text = JSON.stringify(output)
      expect(text).toContain(from)
      expect(validate(PARSE, JSON.parse(text.replace(from, to))), to).not.toEqual([])
    }
    output.tree.children[0] = { ...page, made: 'up' }
    expect(validate(PARSE, output)).not.toEqual([])
    output.tree.children[0] = { ...page, type: 'paragraph' }
    expect(validate(PARSE, output)).not.toEqual([])
    output.tree.children[0] = { ...page, data: {} }
    expect(validate(PARSE, output), 'data is not printed').not.toEqual([])
  })

  it('a .komadoc info.json fits its schema exactly when the package reader accepts it', async () => {
    const first = await readKomaDoc(
      await writeKomaDoc({ text: '[title: Harbour]', syntax: 'koma' }),
    )
    const kept = {
      ...newKomaDocInfo(),
      creatorIdentifier: 'org.example.editor',
      'org.example.editor': { version: 3, custom: ['kept'] },
    }
    const resaved = await readKomaDoc(
      await writeKomaDoc({ text: '[title: Harbour]', syntax: 'koma' }, [], kept),
    )
    for (const info of [
      newKomaDocInfo(),
      first.info,
      resaved.info,
      { version: 2, type: KOMA_TEXT_TYPE },
    ])
      expect(validate(INFO, info), JSON.stringify(info)).toEqual([])
    for (const info of [
      { version: 1, type: KOMA_TEXT_TYPE },
      { version: 2, type: 'net.daringfireball.markdown' },
      { version: 2, type: KOMA_TEXT_TYPE, transient: 'no' },
      { version: 2, type: KOMA_TEXT_TYPE, sourceURL: 7 },
      { version: 2, type: KOMA_TEXT_TYPE, [KOMA_TEXT_TYPE]: { version: 2 } },
      { version: 2, type: KOMA_TEXT_TYPE, [KOMA_TEXT_TYPE]: [] },
      [],
    ]) {
      expect(() => parseKomaDocInfo(JSON.stringify(info))).toThrow()
      expect(validate(INFO, info), JSON.stringify(info)).not.toEqual([])
    }
  })

  it('a theme.json fits its schema exactly when the theme reader has nothing to report', () => {
    const problems = (json: unknown) => {
      const theme = readThemeFolder('harbour', {
        text: new Map([
          ['theme.css', '.slide { color: #123 }'],
          ['theme.json', JSON.stringify(json)],
        ]),
        assets: new Map(),
      })
      if ('error' in theme) throw Error(theme.error)
      return theme.problems
    }
    for (const json of [
      {},
      { name: 'Harbour', version: '1.0.0', license: 'CC-BY-4.0', kinds: ['slide', 'article'] },
      { kinds: ['poster', 'document'], boxStyles: { quote: 'Quote', '-wide_2': 'Wide' } },
    ]) {
      expect(problems(json), JSON.stringify(json)).toEqual([])
      expect(validate(THEME, json), JSON.stringify(json)).toEqual([])
    }
    for (const json of [
      { kinds: ['slide', 'wall'] },
      { boxStyles: { '2col': 'Two columns' } },
      { boxStyles: { quote: '  ' } },
      { boxStyles: { quote: 1 } },
      { boxStyles: ['quote'] },
      { layouts: {} },
    ]) {
      expect(problems(json), JSON.stringify(json)).not.toEqual([])
      expect(validate(THEME, json), JSON.stringify(json)).not.toEqual([])
    }
  })
})

/** The fields each node declares, by `type` (and `kind` for a tag token), as the schema has them. */
function schemaFields(): Map<string, string[]> {
  const fields = new Map<string, string[]>()
  for (const def of Object.values(PARSE.$defs as Record<string, Record<string, unknown>>))
    for (const variant of (def.oneOf as Record<string, unknown>[] | undefined) ?? [def]) {
      const properties = variant.properties as Record<string, { const?: string }> | undefined
      const type = properties?.type?.const
      if (!properties || !type) continue
      const kind = properties.kind?.const
      fields.set(kind ? `${type}/${kind}` : type, Object.keys(properties).sort())
    }
  return fields
}

/** The same from `packages/koma/index.d.ts`, `data` left out as `koma parse --json` leaves it. */
function declaredFields(declarations: string): Map<string, string[]> {
  const fields = new Map<string, string[]>()
  for (const [, body = ''] of declarations.matchAll(/^export interface \w+ \{\n([\s\S]*?)^\}/gm)) {
    const type = /^ {2}type: '(\w+)'$/m.exec(body)?.[1]
    if (!type) continue
    const kind = /^ {2}kind: '(\w+)'$/m.exec(body)?.[1]
    const names = [...body.matchAll(/^ {2}(\w+)\??:/gm)].map((match) => match[1] ?? '')
    fields.set(kind ? `${type}/${kind}` : type, names.filter((name) => name !== 'data').sort())
  }
  return fields
}

/** The members of a union of string literals the declarations export by `name`. */
const declaredUnion = (declarations: string, name: string) =>
  [
    ...(
      new RegExp(`^export type ${name} =([\\s\\S]*?)\\n\\n`, 'm').exec(declarations)?.[1] ?? ''
    ).matchAll(/'([\w-]+)'/g),
  ]
    .map((match) => match[1])
    .sort()

describe('KAST-004: the Koma AST version and its contract', () => {
  /**
   * The schema of a version, without its prose. A published version never changes: a change to
   * the promised shape, even an added field or kind, is the next `AST_VERSION` with its own
   * `koma-parse-v<n>.schema.json`, and this one stays as it is (KAST-004).
   */
  const shape = (value: unknown): unknown => {
    if (Array.isArray(value)) return value.map(shape)
    if (typeof value !== 'object' || value === null) return value
    return Object.fromEntries(
      Object.entries(value)
        .filter(([key]) => key !== 'title' && key !== 'description')
        .map(([key, inner]) => [key, shape(inner)]),
    )
  }

  it('version 1 is fixed: its schema keeps the shape it was published with', () => {
    expect(AST_VERSION).toBe(1)
    const digest = createHash('sha256')
      .update(JSON.stringify(shape(PARSE)))
      .digest('hex')
    expect(digest).toBe('2a1ff5a4b09bfb2cc23c762dbb0e7d63c95cad8065a9f6d97a1d2e485629476c')
  })

  it('koma parse --json names the version and prints the tree the parser gives, without data', async () => {
    const source = '===\ntitle: Fictional walk\n===\n+++\n[box #a x=(1, 2): Kelp]\n:::\nA memo\n'
    const output = await parsed('a.koma', source)
    expect(output.astVersion).toBe(AST_VERSION)
    expect(JSON.stringify(output)).not.toContain('"data"')
    const tree = JSON.parse(JSON.stringify(parse(source)))
    const strip = (node: Record<string, unknown>): unknown => {
      const { data: _internal, ...rest } = node
      return Object.fromEntries(
        Object.entries(rest).map(([key, value]) => [
          key,
          key === 'children' || key === 'attributes'
            ? (value as Record<string, unknown>[]).map(strip)
            : value,
        ]),
      )
    }
    expect(output.tree).toEqual(strip(tree))
  })

  it('prints a small source exactly so, positions and all', async () => {
    const output = await parsed('a.koma', '+++\n[title: Kelp]\n')
    const at = (line: number, column: number, offset: number) => ({ line, column, offset })
    expect(output).toEqual({
      file: 'a.koma',
      digest: createHash('sha256').update('+++\n[title: Kelp]\n').digest('hex'),
      astVersion: 1,
      tree: {
        type: 'root',
        position: { start: at(1, 1, 0), end: at(3, 1, 18) },
        children: [
          {
            type: 'page',
            position: { start: at(1, 1, 0), end: at(3, 1, 18) },
            boundary: { start: at(1, 1, 0), end: at(1, 4, 3) },
            body: { start: at(2, 1, 4), end: at(3, 1, 18) },
            children: [
              {
                type: 'sourceLine',
                kind: 'page',
                value: '+++',
                position: { start: at(1, 1, 0), end: at(1, 4, 3) },
              },
              {
                type: 'element',
                tagName: 'title',
                position: { start: at(2, 1, 4), end: at(2, 14, 17) },
                children: [
                  {
                    type: 'elementTag',
                    position: { start: at(2, 2, 5), end: at(2, 8, 11) },
                    children: [
                      {
                        type: 'tagToken',
                        kind: 'selector',
                        value: 'title',
                        position: { start: at(2, 2, 5), end: at(2, 7, 10) },
                      },
                    ],
                  },
                  {
                    type: 'raw',
                    value: 'Kelp',
                    position: { start: at(2, 9, 12), end: at(2, 13, 16) },
                  },
                ],
              },
              {
                type: 'sourceLine',
                kind: 'text',
                value: '',
                position: { start: at(3, 1, 18), end: at(3, 1, 18) },
              },
            ],
          },
        ],
      },
    })
  })

  it('the library declares the fields and kinds the schema promises, node by node', () => {
    const declarations = readFileSync('packages/koma/index.d.ts', 'utf8')
    expect(Object.fromEntries(declaredFields(declarations))).toEqual(
      Object.fromEntries(schemaFields()),
    )
    const defs = PARSE.$defs as Record<string, { properties: Record<string, { enum?: string[] }> }>
    type Variants = { oneOf: { properties: Record<string, { enum?: string[] }> }[] }
    const tagTokens = (PARSE.$defs as Record<string, Variants>).tagToken?.oneOf ?? []
    expect(declaredUnion(declarations, 'SourceLineKind')).toEqual(
      [...(defs.sourceLine?.properties.kind?.enum ?? [])].sort(),
    )
    expect(declaredUnion(declarations, 'ValueKind')).toEqual(
      [...(tagTokens[1]?.properties.valueKind?.enum ?? [])].sort(),
    )
    expect(declaredUnion(declarations, 'ListItemKind')).toEqual(
      [...(defs.listItem?.properties.valueKind?.enum ?? [])].sort(),
    )
  })
})
