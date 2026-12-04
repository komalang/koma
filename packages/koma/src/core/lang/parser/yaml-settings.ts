import {
  type CST,
  isAlias,
  isMap,
  isNode,
  isScalar,
  LineCounter,
  Parser,
  parseDocument,
  visit,
} from 'yaml'

export interface ParsedSettings {
  /** Original bytes remain the source of truth, including comments and line endings. */
  source: string
  values?: Map<unknown, unknown>
  entries?: {
    key: string
    value: unknown
    line: number
    column: number
    keyRange?: { from: number; to: number }
    valueRange?: { from: number; to: number }
  }[]
  flowRoot?: boolean
  hasReferences?: boolean
  problems: { message: string; line: number; column: number; code?: string }[]
}

/** A settings tree must remain traversable by schema validation and serialization. */
function cyclic(value: unknown, active = new Set<object>(), done = new Set<object>()): boolean {
  if (!value || typeof value !== 'object') return false
  if (active.has(value)) return true
  if (done.has(value)) return false
  active.add(value)
  const children =
    value instanceof Map ? [...value.keys(), ...value.values()] : Array.isArray(value) ? value : []
  if (children.some((child) => cyclic(child, active, done))) return true
  active.delete(value)
  done.add(value)
  return false
}

/**
 * Where each flow collection or quoted value opens that its end never closes. YAML notices
 * an unclosed `[`, `{` or quote only where the next line or the block ends; the writer made
 * the mistake where it opened, so that is where it is said.
 */
function unclosedOpenings(source: string): number[] {
  const openings: number[] = []
  const walk = (token: CST.Token | undefined) => {
    if (!token) return
    if (token.type === 'flow-collection') {
      const close = token.start.source === '[' ? 'flow-seq-end' : 'flow-map-end'
      if (!token.end.some((end) => end.type === close)) openings.push(token.offset)
    }
    if (token.type === 'double-quoted-scalar' || token.type === 'single-quoted-scalar') {
      const quote = token.type === 'double-quoted-scalar' ? '"' : "'"
      if (token.source.length < 2 || !token.source.endsWith(quote)) openings.push(token.offset)
    }
    if ('items' in token)
      for (const item of token.items) {
        walk(item.key ?? undefined)
        walk(item.value ?? undefined)
      }
    if ('value' in token && token.type === 'document') walk(token.value)
  }
  for (const token of new Parser().parse(source)) walk(token)
  return openings.sort((a, b) => a - b)
}

/** Whether a YAML error is about a flow collection or quote that was not closed. */
const unclosedError = (error: { code: string; message: string }) =>
  (error.code === 'BAD_INDENT' && /^Flow (sequence|map)/.test(error.message)) ||
  (error.code === 'MISSING_CHAR' &&
    (/quote/i.test(error.message) || /^Flow (sequence|map) must end/.test(error.message)))

/** Parse YAML 1.2 Core as data; individual settings still require schema validation. */
export function parseYamlSettings(source: string, firstLine = 1): ParsedSettings {
  const counter = new LineCounter()
  const document = parseDocument(source, {
    version: '1.2',
    schema: 'core',
    merge: false,
    uniqueKeys: true,
    stringKeys: true,
    resolveKnownTags: false,
    lineCounter: counter,
    prettyErrors: false,
  })
  let openings: number[] | undefined
  const problems: ParsedSettings['problems'] = [...document.errors, ...document.warnings].map(
    (error) => {
      let pos = error.pos[0]
      if (unclosedError(error)) {
        openings ??= unclosedOpenings(source)
        pos = openings.filter((offset) => offset < pos).at(-1) ?? pos
      }
      const at = counter.linePos(pos)
      return {
        message: error.message,
        line: firstLine + at.line - 1,
        column: at.col,
        code: error.code,
      }
    },
  )
  if (document.directives?.yaml.version !== '1.2')
    problems.push({ message: 'Only YAML 1.2 is supported', line: firstLine, column: 1 })
  if (document.contents !== null && !isMap(document.contents))
    problems.push({ message: 'Settings must be a YAML mapping', line: firstLine, column: 1 })
  if (problems.length) return { source, problems }
  try {
    // Allow normal YAML aliases but limit expansion; cyclic values cannot be
    // used as finite settings and are diagnosed without rewriting the source.
    const value: unknown = document.toJS({ mapAsMap: true, maxAliasCount: 100 })
    if (cyclic(value))
      return {
        source,
        problems: [
          {
            message: 'Cyclic YAML aliases are not supported in settings',
            line: firstLine,
            column: 1,
          },
        ],
      }
    if (value === null) return { source, values: new Map(), entries: [], problems }
    if (value instanceof Map && isMap(document.contents)) {
      let hasReferences = false
      visit(document, (_key, node) => {
        if (isAlias(node) || (isNode(node) && 'anchor' in node && node.anchor)) hasReferences = true
      })
      const entries = document.contents.items.flatMap((pair) => {
        if (!isScalar(pair.key) || typeof pair.key.value !== 'string') return []
        const keyRange = pair.key.range
        const position = counter.linePos(keyRange?.[0] ?? 0)
        const range = isNode(pair.value) ? pair.value.range : undefined
        return [
          {
            key: pair.key.value,
            value: value.get(pair.key.value),
            line: firstLine + position.line - 1,
            column: position.col,
            ...(keyRange ? { keyRange: { from: keyRange[0], to: keyRange[1] } } : {}),
            ...(range ? { valueRange: { from: range[0], to: range[1] } } : {}),
          },
        ]
      })
      return {
        source,
        values: value,
        entries,
        flowRoot: !!document.contents.flow,
        hasReferences,
        problems,
      }
    }
    return {
      source,
      problems: [{ message: 'Settings must be a YAML mapping', line: firstLine, column: 1 }],
    }
  } catch (error) {
    return {
      source,
      problems: [
        {
          message: error instanceof Error ? error.message : String(error),
          line: firstLine,
          column: 1,
        },
      ],
    }
  }
}
