import { TOKEN } from './tag'

/**
 * A note opener uses element attribute tokens and knows none of them (LANG-004): each is kept and
 * reported, including the retired `speak`, whose unspoken text now goes in a `[[` block.
 */
export function noteAttributes(line: string, from: number) {
  const findings: { code: 'unknown-note-attribute'; from: number; to: number }[] = []
  for (const token of line.slice(3).matchAll(TOKEN)) {
    const start = from + 3 + token.index
    findings.push({ code: 'unknown-note-attribute', from: start, to: start + token[0].length })
  }
  return { findings }
}
