/**
 * Read-only iframe embed code generator for exported standalone Koma HTML decks (EXP-004, EMB-001).
 */

export interface IframeEmbedOptions {
  /** URL of the exported standalone HTML file (https:, http:, or relative path). */
  src: string
  /** Accessible iframe title. Defaults to "Koma slides". */
  title?: string
  /** CSS aspect-ratio value such as "16 / 9" or "4 / 3". Defaults to "16 / 9". */
  aspectRatio?: string
  /** CSS width value. Defaults to "100%". */
  width?: string
  /** 1-based starting slide number appended as `#N`. */
  startPage?: number
  /** Whether to grant fullscreen permission on the iframe. Defaults to true. */
  allowFullscreen?: boolean
}

const escapeAttr = (value: string) =>
  value
    .replaceAll('&', '&amp;')
    .replaceAll('"', '&quot;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')

const SAFE_URL_SCHEME = /^[a-z][a-z0-9+.-]*:/i

/** Validates and normalizes an iframe embed URL, rejecting script/data schemes and control chars. */
function normalizeEmbedSrc(raw: string, startPage?: number): string {
  const trimmed = raw.trim()
  if (
    !trimmed ||
    [...trimmed].some((ch) => {
      const code = ch.charCodeAt(0)
      return code < 0x20 || code === 0x7f
    })
  )
    throw new Error('Embed src must be a non-empty URL or relative path')
  if (SAFE_URL_SCHEME.test(trimmed)) {
    const parsed = new URL(trimmed)
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:')
      throw new Error(`Unsupported embed URL protocol: ${parsed.protocol}`)
  }
  const base = trimmed.split('#')[0] ?? trimmed
  if (startPage !== undefined) {
    if (!Number.isInteger(startPage) || startPage < 1)
      throw new Error('startPage must be a positive integer')
    return `${base}#${startPage}`
  }
  return trimmed
}

const SAFE_CSS_VALUE = /^[0-9a-zA-Z.% /-]+$/

/**
 * Generates a responsive, read-only `<iframe>` HTML snippet for embedding an exported Koma HTML
 * deck into an external web page without interfering with the host page.
 */
export function buildIframeEmbedSnippet(options: IframeEmbedOptions): string {
  const src = normalizeEmbedSrc(options.src, options.startPage)
  const title = (options.title ?? 'Koma slides').trim() || 'Koma slides'
  const aspectRatio = (options.aspectRatio ?? '16 / 9').trim()
  const width = (options.width ?? '100%').trim()
  if (!SAFE_CSS_VALUE.test(aspectRatio)) throw new Error('Invalid aspectRatio value')
  if (!SAFE_CSS_VALUE.test(width)) throw new Error('Invalid width value')
  const allowFullscreen = options.allowFullscreen ?? true
  const attrs = [
    `src="${escapeAttr(src)}"`,
    `title="${escapeAttr(title)}"`,
    'loading="lazy"',
    'referrerpolicy="no-referrer"',
    'sandbox="allow-scripts allow-same-origin allow-presentation"',
    ...(allowFullscreen ? ['allow="fullscreen"', 'allowfullscreen'] : []),
    `style="width: ${escapeAttr(width)}; aspect-ratio: ${escapeAttr(aspectRatio)}; border: 0;"`,
  ]
  return `<iframe ${attrs.join(' ')}></iframe>`
}
