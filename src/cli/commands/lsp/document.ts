/**
 * One document an editor holds, as `koma lsp` reads it (CLI-018): the language core reads its
 * text with LF line breaks and no byte order mark, as `koma lint` reads a file; positions go back
 * to the editor's own text, whose lines and characters are the same.
 */
import type { AstDocument } from '../../../core/lang/ast/tree'
import { formatKoma } from '../../../core/lang/format'
import { minimalChanges } from '../../../core/lang/format/minimal-changes'
import { parseKoma } from '../../../core/lang/parser'
import { readText } from '../../../io/public/text-format'
import { advised, type themeOf } from '../findings'
import type { sourceFindings } from '../lint'
import { type LineIndex, lineIndex } from './positions'

/** What `koma lint` finds, as the server keeps it for a document's version. */
export type SourceFinding = Awaited<ReturnType<typeof sourceFindings>>[number]
/** The theme a document is read against, when one is read. */
export type DocumentTheme = ReturnType<typeof themeOf>['selectedTheme']

export interface Analysed {
  /** The source as written, without a byte order mark: what the formatter reads. */
  written: string
  /** The source with LF line breaks: what the linter and the parser read. */
  text: string
  /** Positions over `written` and over `text`, in the editor's own lines and characters. */
  writtenIndex: LineIndex
  index: LineIndex
  tree: () => AstDocument
}

export function analyse(raw: string): Analysed {
  const bom = raw.startsWith('\uFEFF') ? 1 : 0
  const written = raw.slice(bom)
  const { text } = readText(written)
  let tree: AstDocument | undefined
  return {
    written,
    text,
    writtenIndex: lineIndex(written, bom),
    index: lineIndex(text, bom),
    tree: () => {
      tree ??= parseKoma(text)
      return tree
    },
  }
}

const SEVERITY = { error: 1, warning: 2, note: 3 } as const

/** Where a finding is: its own range, else its whole line, else the start. */
function rangeOf(document: Analysed, finding: SourceFinding) {
  if ('range' in finding && finding.range)
    return document.index.range(finding.range.from, finding.range.to)
  if (finding.line) return document.index.lineRange(finding.line - 1)
  return document.index.range(0, 0)
}

/** Findings as Language Server diagnostics, said as `koma lint` says them. */
export function diagnostics(document: Analysed, findings: readonly SourceFinding[]) {
  return advised(findings).map((finding) => ({
    range: rangeOf(document, finding),
    severity: SEVERITY[finding.level],
    code: finding.code,
    source: 'koma',
    message: `${finding.code}${finding.detail ? `: ${finding.detail}` : ''}${finding.advice ? ` (${finding.advice})` : ''}`,
  }))
}

/** The standard form (LANG-019) as edits that do not overlap, as `koma format --write` writes it. */
export function formatting(document: Analysed) {
  const { written } = document
  return minimalChanges(written, formatKoma(written).changes).map((change) => ({
    range: document.writtenIndex.range(change.from, change.to),
    newText: change.insert,
  }))
}
