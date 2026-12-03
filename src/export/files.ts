const GENERIC_DIR = /^(?:desktop|downloads|documents|home|users|tmp|temp|var|root)$/i

/** Strip a deck file extension when deriving a title or file stem from a file name (SLD-010). */
export const exportName = (name: string | undefined): string =>
  (name ?? '').replace(/\.(koma|komadoc|md|markdown)$/i, '')

/**
 * The human-readable title of an exported PDF, PowerPoint, or HTML document (SLD-010, EXP-001):
 * the deck's title (`title:`, else first `[title:]`) first, falling back to the file name without
 * its extension.
 */
export const exportTitle = (deckTitle: string | undefined, fileName: string | undefined): string =>
  deckTitle?.trim() || exportName(fileName)

/** Whether `fileName` is the generic default document name (`main.koma` / `main.komadoc`). */
export const isGenericMainFile = (fileName: string | undefined): boolean =>
  !!fileName && /^main$/i.test(exportName(fileName.split(/[/\\]/).pop()))

/**
 * Extract the immediate project folder name from a file location/path (SLD-010).
 * Returns `undefined` when no parent folder is known or when the file sits directly in a generic
 * OS directory (`Desktop`, `Downloads`, `Documents`, `/Users/<user>`, `/home/<user>`, etc.).
 */
export function parentFolderName(location: string | undefined): string | undefined {
  const parts = location?.split(/[/\\]/).filter(Boolean)
  if (!parts || parts.length < 2) return undefined
  if (parts.length === 3 && /^(?:users|home)$/i.test(parts[0] ?? '')) return undefined
  const parent = parts[parts.length - 2]
  return parent && !GENERIC_DIR.test(parent) ? parent : undefined
}

/**
 * Sanitize a candidate title or stem for a downloaded export file name (SLD-010): replace path
 * separators and forbidden characters with `-`, trim leading/trailing dots and whitespace, cap
 * length, and return empty string when nothing safe remains.
 */
export function sanitizeExportStem(raw: string | undefined): string {
  const cleaned = (raw ?? '')
    // biome-ignore lint/suspicious/noControlCharactersInRegex: replace ASCII control characters in filenames
    .replace(/[\x00-\x1f/\\<>:"|?*]/g, '-')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^\.+|[. ]+$/g, '')
    .slice(0, 120)
    .replace(/[. ]+$/, '')
  return /^-*$/.test(cleaned) ? '' : cleaned
}

/**
 * The default file stem for an exported artifact (`.komadoc`, `.pdf`, `.pptx`, `.html`) (SLD-010):
 * - Generic `main.koma`: parent project folder name -> deck title -> `main`.
 * - Any other named file (e.g. `talk-v2.koma`, `deck.koma`): original file stem -> deck title -> fallback.
 * - Unsaved draft (no file): deck title -> fallback (`main`).
 */
export const exportFileStem = (
  deckTitle: string | undefined,
  fileName: string | undefined,
  options: {
    location?: string | undefined
    folderName?: string | undefined
    fallback?: string
  } = {},
): string => {
  const generic = isGenericMainFile(fileName)
  const base = !fileName
    ? undefined
    : generic
      ? (options.folderName ?? parentFolderName(options.location))
      : exportName(fileName)
  return (
    sanitizeExportStem(base) ||
    sanitizeExportStem(deckTitle) ||
    (generic ? 'main' : (options.fallback ?? 'main'))
  )
}

/** A file a slide or a style points to, as a data URL, or undefined if it cannot be read (AST-007, EXP-004). */
export async function fileData(url: string, signal?: AbortSignal): Promise<string | undefined> {
  if (signal?.aborted) throw Error('Resource embedding was cancelled')
  if (url.startsWith('data:')) return url
  const response = await fetch(url, signal ? { signal } : undefined).catch((error) => {
    if (signal?.aborted) throw error
    return undefined
  })
  if (!response?.ok) return undefined
  const blob = await response.blob()
  return new Promise<string | undefined>((resolve) => {
    const reader = new FileReader()
    const finish = (value: string | undefined) => {
      signal?.removeEventListener('abort', cancel)
      resolve(value)
    }
    const cancel = () => {
      reader.abort()
      finish(undefined)
    }
    reader.onload = () => finish(String(reader.result))
    reader.onerror = () => finish(undefined)
    reader.onabort = () => finish(undefined)
    signal?.addEventListener('abort', cancel, { once: true })
    if (signal?.aborted) return cancel()
    reader.readAsDataURL(blob)
  })
}
