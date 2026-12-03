/**
 * Line endings (FMT-001). The editor and the model work in LF; a file keeps
 * the line ending it was read with: LF, CRLF or a lone CR (LANG-003). A file
 * that mixes them is saved with the one it uses most (Q-018).
 */
import { mostUsedEnding } from '../../core/lang/format/line-feeds'

export type LineEnding = '\n' | '\r\n' | '\r'

/** The file's line ending: the one most of its line breaks use, LF when they tie. */
export const detectLineEnding = (text: string): LineEnding => mostUsedEnding(text)

export const toLF = (text: string) => text.replace(/\r\n?/g, '\n')

export const fromLF = (text: string, ending: LineEnding) =>
  ending === '\n' ? text : text.replace(/\n/g, ending)

/** Whether a stored format names a line ending a file can be written with. */
export const isLineEnding = (value: unknown): value is LineEnding =>
  value === '\n' || value === '\r\n' || value === '\r'
