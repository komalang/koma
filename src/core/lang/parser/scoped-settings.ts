/** One source-preserving writer for document/page YAML blocks, independent of CSS ordering. */

import { changeBetween } from '../format/diff'
import type { TextChange } from '../text'
import { readText } from '../text'
import { nodes } from '../tree'
import { scanLines, trailingComment, valueRange } from './lines'
import { yamlBlocks } from './yaml-blocks'

/** The line-based writer cannot safely rewrite a flow mapping or an alias graph. */
export function hasProtectedYamlSettings(source: string): boolean {
  return yamlBlocks(source, scanLines(source).lines).some(
    (block) =>
      block.parsed.flowRoot || block.parsed.hasReferences || block.parsed.problems.length > 0,
  )
}

export function writeScopedSetting(
  source: string,
  key: string,
  value: string | undefined,
  pageIndex?: number,
): TextChange | undefined {
  const read = readText(source)
  if (
    read.findings.some((f) =>
      ['bad-yaml', 'duplicate-setting', 'unclosed-settings', 'misplaced-scoped-block'].includes(
        f.code,
      ),
    )
  )
    return undefined
  const pages = nodes(read.tree),
    page = pageIndex === undefined ? undefined : pages[pageIndex]
  if (pageIndex !== undefined && !page?.src) return undefined
  const all = scanLines(source).lines
  const lines = all.filter((line) => {
    if (!('of' in line)) return false
    if (pageIndex === undefined) return line.of === 'deck'
    return (
      line.of === 'page' && line.from >= (page?.src?.from ?? 0) && line.from < (page?.src?.to ?? 0)
    )
  })
  const matches = (written: string) => written === key
  const own = lines.filter((l) => l.kind === 'setting' && matches(l.key))
  // Lines written are ended as the page's (or the deck's) own first line is.
  const start = pageIndex === undefined ? 0 : (page?.src?.from ?? 0)
  const end = source.indexOf('\n', start)
  const eol =
    end < 0 ? (source.includes('\r\n') ? '\r\n' : '\n') : source[end - 1] === '\r' ? '\r\n' : '\n'
  const edits: TextChange[] = []
  const span = (from: number, to: number) => ({
    from,
    to: Math.min(source.length, to + (source[to] === '\n' ? 1 : 0)),
  })
  const first = own[0]
  // Flow mappings and aliases need a structured edit; never guess at their ownership.
  let multiline: { from: number; to: number } | undefined
  const currentBlock = yamlBlocks(source, all).find((block) =>
    pageIndex === undefined
      ? block.of === 'deck'
      : block.of === 'page' &&
        block.bodyFrom > (page?.src?.from ?? 0) &&
        block.bodyFrom < (page?.src?.to ?? 0),
  )
  if (currentBlock) {
    const parsed = currentBlock.parsed
    if (parsed.flowRoot || parsed.hasReferences) return undefined
    const entries = parsed.entries?.filter((item) => matches(item.key)) ?? []
    // Reading can resolve two spellings. Editing must not delete the other authored key.
    if (entries.length > 1) return undefined
    const entry = entries[0]
    if (entry && !first) return undefined
    if (entry?.valueRange && first) {
      const from = currentBlock.bodyFrom + entry.valueRange.from
      const to = currentBlock.bodyFrom + entry.valueRange.to
      if (from < first.from) return undefined
      if (to > first.to) multiline = { from, to }
    }
    if (first?.kind === 'setting' && first.problem && !multiline) return undefined
  }
  if (first?.kind === 'setting' && value !== undefined) {
    if (multiline) {
      const suffix = source.slice(multiline.from, multiline.to).endsWith('\n') ? eol : ''
      edits.push({ ...multiline, insert: value + suffix })
    } else {
      const at = valueRange(first.text, first.valueAt)
      const comment = at.from === at.to && first.text[at.to] === '#'
      edits.push({
        from: first.from + at.from,
        to: first.from + at.to,
        insert: comment ? `${value} ` : value,
      })
    }
  }
  for (const line of own.slice(value === undefined ? 0 : 1)) {
    const comment = line.kind === 'setting' ? trailingComment(line.text, line.valueAt) : undefined
    const end = line === first && multiline ? multiline.to : line.to
    edits.push({ ...span(line.from, end), insert: comment ? `${comment}${eol}` : '' })
  }
  if (!first && value !== undefined) {
    const close = lines.find((l) => l.kind === 'front' && l.edge === 'close')
    if (close) edits.push({ from: close.from, to: close.from, insert: `${key}: ${value}${eol}` })
    else {
      const start = page?.src?.from ?? (source.startsWith('\ufeff') ? 1 : 0)
      const from = start === 0 && source.startsWith('\ufeff') ? 1 : start
      const ruled = all.some(
        (line) => pageIndex !== undefined && line.kind === 'page' && line.from === start,
      )
      const newline = ruled ? source.indexOf('\n', from) : -1
      const lineEnd = ruled ? (newline < 0 ? source.length : newline + 1) : from
      // A page marker has one empty line after it, then its settings block (LANG-019): the
      // block goes after that empty line, adding it when the marker has none.
      const blankAfter = ruled ? (/^[ \t]*\r?\n/.exec(source.slice(lineEnd))?.[0] ?? '') : ''
      const at = lineEnd + blankAfter.length
      const lead = ruled ? `${newline < 0 ? eol : ''}${blankAfter ? '' : eol}` : ''
      const fence = pageIndex === undefined ? '===' : '---'
      edits.push({
        from: at,
        to: at,
        insert: `${lead}${fence}${eol}${key}: ${value}${eol}${fence}${eol}${eol}`,
      })
    }
  }
  if (value === undefined && first) {
    let open: (typeof lines)[number] | undefined
    const marker =
      pageIndex !== undefined
        ? all.find((line) => line.kind === 'page' && line.from === page?.src?.from)
        : undefined
    for (const line of lines) {
      if (line.kind === 'front' && line.edge === 'open') open = line
      if (line.kind === 'front' && line.edge === 'close' && open) {
        const start = open.from
        const inside = all.filter((l) => l.from > start && l.from < line.from)
        if (
          inside.some((l) => l.kind === 'setting' && matches(l.key)) &&
          inside.every(
            (l) =>
              l.kind === 'setting' &&
              matches(l.key) &&
              trailingComment(l.text, l.valueAt) === undefined,
          )
        ) {
          for (let i = edits.length - 1; i >= 0; i--)
            if ((edits[i]?.from ?? -1) >= open.from && (edits[i]?.to ?? Infinity) <= line.to + 1)
              edits.splice(i, 1)
          const from = open.from === 0 && source.startsWith('\ufeff') ? 1 : open.from
          const after = Math.min(source.length, line.to + (source[line.to] === '\n' ? 1 : 0))
          const blank = /^[ \t]*\r?\n/.exec(source.slice(after))?.[0] ?? ''
          // A block takes its own following blank line, so the marker keeps the one empty line
          // before it (LANG-019). A block written with no empty line after its marker leaves
          // the marker with that empty line instead.
          const afterMarker = marker !== undefined && source.slice(marker.to + 1, open.from) === ''
          edits.push(
            afterMarker
              ? { from, to: after, insert: blank ? '' : eol }
              : { from, to: after + blank.length, insert: '' },
          )
        }
        open = undefined
      }
    }
  }
  if (!edits.length) return undefined
  let out = source
  for (const edit of edits.sort((a, b) => b.from - a.from))
    out = out.slice(0, edit.from) + edit.insert + out.slice(edit.to)

  return changeBetween(source, out)
}
