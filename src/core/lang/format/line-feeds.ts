/**
 * A line ends at LF, CRLF or a lone CR (LANG-003, KAST-001). Koma is read with a lone CR made
 * an LF: both are one UTF-16 unit, so every offset, range and position stays the one in the text
 * as written, and the reader needs to know only LF and CRLF.
 */
export const lineFeeds = (source: string): string =>
  source.includes('\r') ? source.replace(/\r(?!\n)/g, '\n') : source

/** The line ending most of a text's line breaks use, LF when they tie (FMT-001). */
export function mostUsedEnding(text: string): '\n' | '\r\n' | '\r' {
  const crlf = text.match(/\r\n/g)?.length ?? 0
  const lf = (text.match(/\n/g)?.length ?? 0) - crlf
  const cr = (text.match(/\r/g)?.length ?? 0) - crlf
  if (crlf > lf && crlf >= cr) return '\r\n'
  return cr > lf && cr > crlf ? '\r' : '\n'
}
