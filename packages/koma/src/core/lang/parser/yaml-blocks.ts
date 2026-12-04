import type { Line } from './lines'
import { type ParsedSettings, parseYamlSettings } from './yaml-settings'

export interface YamlBlock {
  of: 'deck' | 'page'
  firstIndex: number
  lastIndex: number
  bodyFrom: number
  parsed: ParsedSettings
}

export interface YamlSource {
  of: 'deck' | 'page'
  firstIndex: number
  lastIndex: number
  bodyFrom: number
  bodyTo: number
}

/** Boundaries read from the scanner for concrete syntax diagnostics. */
export function scanYamlSources(sourceLength: number, lines: readonly Line[]): YamlSource[] {
  const sources: YamlSource[] = []
  let opening: Line | undefined
  for (const line of lines) {
    if (line.kind === 'page' || (line.kind === 'front' && line.edge === 'open')) {
      opening = line
      continue
    }
    if (line.kind !== 'front' || line.edge !== 'close' || opening?.kind !== 'front') continue
    if (line.of !== opening.of) continue
    sources.push({
      of: line.of,
      firstIndex: opening.index + 1,
      lastIndex: line.index - 1,
      bodyFrom: Math.min(sourceLength, opening.to + 1),
      bodyTo: line.from,
    })
    opening = undefined
  }
  return sources
}

/** The deck settings block: its YAML body's span, the `===` lines left out, when there is one. */
export const deckBlock = (sources: readonly YamlSource[]) =>
  yamlBody(sources.find((source) => source.of === 'deck'))

/** A settings block's YAML body span, its fences left out. */
export const yamlBody = (
  source: YamlSource | undefined,
): { from: number; to: number } | undefined =>
  source && { from: source.bodyFrom, to: source.bodyTo }

export function yamlBlocks(source: string, lines: readonly Line[]): YamlBlock[] {
  return decodeYamlBlocks(source, scanYamlSources(source.length, lines))
}

/** Decode complete settings blocks without rewriting or consuming source. */
function decodeYamlBlocks(source: string, locations: readonly YamlSource[]): YamlBlock[] {
  return locations.map(yamlDecoder(source))
}

/**
 * Decodes one complete settings block at a time, in source order. Repeated simple settings are
 * common across pages: each body is parsed once, and each block gets mappings of its own.
 */
export function yamlDecoder(source: string): (location: YamlSource) => YamlBlock {
  // Restrict reuse to plain scalar values so each returned mapping remains independent of the
  // others.
  const simple = new Map<string, { parsed: ParsedSettings; firstLine: number }>()
  return ({ of, firstIndex, lastIndex, bodyFrom, bodyTo }) => {
    const body = source.slice(bodyFrom, bodyTo)
    const firstLine = firstIndex + 1
    const cached = simple.get(body)
    const parsed = cached
      ? {
          ...cached.parsed,
          values: new Map(cached.parsed.values),
          ...(cached.parsed.entries
            ? {
                entries: cached.parsed.entries.map((entry) => ({
                  ...entry,
                  line: entry.line + firstLine - cached.firstLine,
                  ...(entry.valueRange ? { valueRange: { ...entry.valueRange } } : {}),
                })),
              }
            : {}),
          problems: [],
        }
      : parseYamlSettings(body, firstLine)
    if (
      !cached &&
      !parsed.problems.length &&
      !parsed.hasReferences &&
      parsed.values &&
      parsed.entries &&
      [...parsed.values.values()].every((value) => value === null || typeof value !== 'object')
    )
      simple.set(body, { parsed, firstLine })
    return { of, firstIndex, lastIndex, bodyFrom, parsed }
  }
}
