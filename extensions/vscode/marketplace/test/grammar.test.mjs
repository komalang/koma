import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import test from 'node:test'
import oniguruma from 'vscode-oniguruma'
import textmate from 'vscode-textmate'

const require = createRequire(import.meta.url)
const grammarPath = new URL('../syntaxes/koma.tmLanguage.json', import.meta.url)
const wasm = await readFile(require.resolve('vscode-oniguruma/release/onig.wasm'))
await oniguruma.loadWASM(wasm)
const registry = new textmate.Registry({
  onigLib: Promise.resolve({
    createOnigScanner: (patterns) => new oniguruma.OnigScanner(patterns),
    createOnigString: (text) => new oniguruma.OnigString(text),
  }),
  loadGrammar: async (scope) =>
    scope === 'text.koma'
      ? textmate.parseRawGrammar(await readFile(grammarPath, 'utf8'), grammarPath.pathname)
      : null,
})
const grammar = await registry.loadGrammar('text.koma')

test('The TextMate grammar colors Koma page separators, comments, tags and attributes', () => {
  for (const [line, expected] of [
    ['+++', 'keyword.control.page.koma'],
    ['; fictional note', 'comment.line.semicolon.koma'],
    ['[title#cover color="blue": Example]', 'entity.name.tag.koma'],
    ['[title#cover color="blue": Example]', 'entity.other.attribute-name.koma'],
    ['[title#cover color="blue": Example]', 'string.quoted.koma'],
  ]) {
    const scopes = grammar.tokenizeLine(line).tokens.flatMap(({ scopes }) => scopes)
    assert.ok(scopes.includes(expected), `${line} should receive ${expected}`)
  }
})

test('An unfinished settings block recovers coloring at a page boundary', () => {
  const open = grammar.tokenizeLine('===')
  const recovered = grammar.tokenizeLine('+++', open.ruleStack)
  assert.ok(recovered.tokens.some(({ scopes }) => scopes.includes('keyword.control.page.koma')))
})

test('LANG-003: a semicolon is a comment, except inside a code fence', () => {
  const isComment = (tokenized) =>
    tokenized.tokens.some(({ scopes }) => scopes.includes('comment.line.semicolon.koma'))
  assert.equal(isComment(grammar.tokenizeLine('// ordinary text')), false)
  const start = grammar.tokenizeLine('```')
  assert.equal(isComment(grammar.tokenizeLine('; literal in code', start.ruleStack)), false)
  assert.equal(isComment(grammar.tokenizeLine('; Koma comment')), true)
})
