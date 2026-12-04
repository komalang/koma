/**
 * The deck's settings in Koma text (LANG-002): `name`, `size`, `theme`, `lang` and the like,
 * between `===` lines at the top. A setting is written in place of the one there, and every other
 * line, comments among them, stays as written. A deck with no settings gets an `===` block.
 */

import { applyChanges } from './format'
import { changeBetween } from './format/diff'
import { scanLines } from './parser/lines'
import { writeScopedSetting } from './parser/scoped-settings'
import { parseYamlSettings } from './parser/yaml-settings'
import type { TextChange } from './text'

/**
 * A value as the YAML subset reads it back (LANG-021): plain when it can be, in double quotes when
 * plain would read it otherwise (a `: `, a ` #`, spaces at its ends, nothing, a mark YAML reads).
 */
export const spellSetting = (value: string, key?: string) => {
  if ((key === 'paginate' || key === 'skip') && /^(?:true|false)$/.test(value)) return value
  if (/^\s|\s$|^$|:\s|\s#|^[|>{[&*!%@`"'#-]/.test(value)) return JSON.stringify(value)
  const parsed = parseYamlSettings(`value: ${value}\n`)
  return !parsed.problems.length && parsed.values?.get('value') === value
    ? value
    : JSON.stringify(value)
}

/** The change that writes `key: value` among the deck's settings, or takes the setting out. */
export function setKomaSetting(
  src: string,
  key: string,
  value: string | undefined,
): TextChange | undefined {
  const change = writeScopedSetting(
    src,
    key,
    value === undefined ? undefined : spellSetting(value, key),
  )
  if (!change) return undefined
  const written = applyChanges(src, [change])
  const hadBlock = hasDeckBlock(src)
  const hasBlock = hasDeckBlock(written)
  if (hadBlock === hasBlock) return change
  const bom = src.startsWith('\ufeff') ? '\ufeff' : ''
  if (hasBlock) {
    // A new block takes the file start. Its closing `===` is followed by one blank line
    // before written content (LANG-019); authored blank lines there already separate it.
    const content = src.slice(bom.length)
    const close = scanLines(written).lines.find(
      (line) => line.kind === 'front' && line.of === 'deck' && line.edge === 'close',
    )
    if (!close) return change
    const end = written.indexOf('\n', close.to)
    const block = written.slice(0, end < 0 ? written.length : end + 1)
    const eol = block.endsWith('\r\n') ? '\r\n' : '\n'
    const separated = content === '' || /^[ \t]*\r?\n/.test(content) ? '' : eol
    return changeBetween(src, block + separated + content)
  }
  // The removed block held the file start; the file start has no blank lines (LANG-019),
  // so the blank lines that parted the block from the first page go with it.
  const rest = written.slice(bom.length).replace(/^(?:[ \t]*\r?\n)+/, '')
  return changeBetween(src, bom + rest)
}

const hasDeckBlock = (source: string) =>
  scanLines(source).lines.some(
    (line) => line.kind === 'front' && line.of === 'deck' && line.edge === 'open',
  )
