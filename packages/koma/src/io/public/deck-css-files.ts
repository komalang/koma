/**
 * The style sheets a deck's `css:` names by path (LANG-002), read as text. A file is admitted as a
 * picture is, from inside the deck's folder only, and is UTF-8 of at most `MAX_CSS_BYTES`; one that
 * is missing, too large or not UTF-8 is left out, and the deck says so (`css-file-unavailable`).
 */
import { deckCssFiles } from '../../core/lang/css/deck-css'

export const MAX_CSS_BYTES = 256 * 1024

/** The text of a style sheet's bytes, or nothing when they are too many or not UTF-8. */
export function decodeCssFile(bytes: Uint8Array): string | undefined {
  if (bytes.byteLength > MAX_CSS_BYTES) return undefined
  try {
    return new TextDecoder('utf-8', { fatal: true, ignoreBOM: false }).decode(bytes)
  } catch {
    return undefined
  }
}

/** A style sheet already read as text, kept only when it is within the size limit. */
export const admitCssText = (text: string): string | undefined =>
  new TextEncoder().encode(text).byteLength > MAX_CSS_BYTES ? undefined : text

/**
 * The deck's named style sheets that `read` holds, by path; nothing when it names none, so a deck
 * without CSS files is built as before.
 */
export function deckCssFileMap(
  source: string,
  read: (path: string) => string | undefined,
): Map<string, string> | undefined {
  const paths = deckCssFiles(source)
  if (!paths.length) return undefined
  const files = new Map<string, string>()
  for (const path of paths) {
    const text = read(path)
    const admitted = text === undefined ? undefined : admitCssText(text)
    if (admitted !== undefined) files.set(path, admitted)
  }
  return files
}

/** As `deckCssFileMap`, for readers that read a file's bytes asynchronously. */
export async function readDeckCssFiles(
  source: string,
  read: (path: string) => Promise<Uint8Array>,
): Promise<Map<string, string> | undefined> {
  const paths = deckCssFiles(source)
  if (!paths.length) return undefined
  const files = new Map<string, string>()
  for (const path of paths) {
    try {
      const text = decodeCssFile(await read(path))
      if (text !== undefined) files.set(path, text)
    } catch {
      // Left out; the deck says the file is unavailable.
    }
  }
  return files
}
