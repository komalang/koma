import { folderPath } from '../core/model/resources/folder-path'
import { standInUrl } from '../core/model/resources/picture-size'
import type { RenderContext } from './context'

const ESCAPES: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
}

export const escapeHtml = (text: string) =>
  text.replace(/[&<>"']/g, (char) => ESCAPES[char] ?? char)

/**
 * A URL that is safe to put in `href` or `src`, or null. Relative URLs and
 * http, https and mailto pass; anything else, `javascript:` above all, does not.
 *
 * The URL is first cleaned the way browsers clean it before reading the
 * scheme (leading and trailing controls and spaces dropped, tabs and line
 * breaks removed anywhere), so `\u0001javascript:` or `java\tscript:` cannot
 * slip past as a relative URL.
 */
export function safeUrl(url: string): string | null {
  const cleaned = trimControls(url).replace(/[\t\n\r]/g, '')
  const scheme = /^([a-z][a-z0-9+.-]*):/i.exec(cleaned)?.[1]?.toLowerCase()
  if (scheme && !['http', 'https', 'mailto'].includes(scheme)) return null
  return cleaned
}

/** Drops control characters and spaces (U+0000 to U+0020) from both ends. */
function trimControls(text: string): string {
  let from = 0
  let to = text.length
  while (from < to && text.charCodeAt(from) <= 0x20) from++
  while (to > from && text.charCodeAt(to - 1) <= 0x20) to--
  return text.slice(from, to)
}

/** ` data-from="…" data-to="…"`, the range a rendered element came from (RND-011). */
export const rangeAttributes = (from: number, to: number, cx?: { ranges?: boolean }) =>
  cx?.ranges === false ? '' : ` data-from="${from}" data-to="${to}"`

/** ` data-tex-end="…"`, where a formula's TeX ends, for putting the cursor there (BOX-003). */
export const texEnd = (at: number, cx?: { ranges?: boolean }) =>
  cx?.ranges === false ? '' : ` data-tex-end="${at}"`

/** A relative path resolved against the deck's URL (RND-006); anything else unchanged. */
function resolveUrl(url: string, base: string | undefined): string {
  const trimmed = url.trim()
  if (
    !base ||
    /^[a-z][a-z0-9+.-]*:/i.test(trimmed) ||
    trimmed.startsWith('/') ||
    trimmed.startsWith('#')
  ) {
    return trimmed
  }
  try {
    return new URL(trimmed, base).href
  } catch {
    return trimmed
  }
}

/**
 * The path, inside an opened folder, that a relative URL names: `./` and `..`
 * resolved and escapes decoded. Undefined for absolute URLs, root paths and
 * paths that leave the folder (RND-006).
 */
export { folderPath } from '../core/model/resources/folder-path'

/**
 * Where an image comes from: the opened folder's copy if it holds the path, a stand-in of its
 * size while it is still arriving (GH-004), else the path resolved against the deck (RND-006);
 * null if unsafe.
 */
export function imageSource(
  url: string,
  cx: Pick<RenderContext, 'base' | 'images'>,
): string | null {
  const path = folderPath(url)
  const local = path === undefined ? undefined : cx.images?.get(path)
  // A picture still arriving keeps its room, once its size is known, and is never looked for
  // anywhere else meanwhile (GH-004).
  if (local === undefined && path !== undefined && cx.images?.arriving?.has(path)) {
    const size = cx.images.arriving.get(path)
    return size ? standInUrl(size) : null
  }
  if (path !== undefined && cx.images?.unavailable?.has(path)) return null
  if (cx.images?.localOnly) return local ?? null
  return local ?? safeUrl(resolveUrl(url, cx.base))
}
