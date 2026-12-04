/** The messages between an embed and the frame that draws its pages (EMB-001). */

/** From the embed: draw this text, and show this page of it. */
export interface DrawRequest {
  type: 'koma-draw'
  id: number
  text: string
  /** Where the sample's pictures are found. */
  base: string
  /** The page shown, from 0. */
  page: number
}

/** From the embed: show another page of what was drawn last. */
interface PageRequest {
  type: 'koma-page'
  page: number
  instant?: true
}

/** From the frame: it can draw. */
interface FrameReady {
  type: 'koma-ready'
}

/** From the frame: the text is drawn; how many pages, and their size. */
interface Drawn {
  type: 'koma-drawn'
  id: number
  pages: number
  width: number
  height: number
}

/** From the frame: the text could not be drawn. */
interface DrawFailed {
  type: 'koma-failed'
  id: number
  detail: string
}

export type ToFrame = DrawRequest | PageRequest
export type FromFrame = FrameReady | Drawn | DrawFailed

const TYPES = new Set(['koma-draw', 'koma-page', 'koma-ready', 'koma-drawn', 'koma-failed'])

/** Whether a message is one of these, by shape; anything else on the page is ignored. */
export const isMessage = (data: unknown): data is ToFrame | FromFrame =>
  typeof data === 'object' &&
  data !== null &&
  TYPES.has((data as { type?: unknown }).type as string)

/**
 * The frame may be served from another origin than the page it is embedded in (EMB-003), so the
 * embed names its page's origin in the frame's address, and each side writes only to the other's
 * origin and reads only messages from the other's window and origin.
 */
const PARENT = 'parent='

/** The frame's address, naming the origin of the page that embeds it. */
export const frameAddress = (frame: string, parentOrigin: string): string =>
  `${frame.replace(/#.*$/, '')}#${PARENT}${encodeURIComponent(parentOrigin)}`

/** The embedding page's origin, as the frame's address names it; else the frame's own. */
export function parentOriginOf(hash: string, own: string): string {
  const named = hash.replace(/^#/, '')
  if (!named.startsWith(PARENT)) return own
  try {
    const origin = decodeURIComponent(named.slice(PARENT.length))
    // Only an opaque origin or a real http(s) origin is trusted; `*` or a path falls back.
    if (origin === 'null') return origin
    const url = new URL(origin)
    return /^https?:$/.test(url.protocol) && url.origin === origin ? origin : own
  } catch {
    return own
  }
}

/**
 * The target a message to an origin is posted with. A page from a file or a sandbox has an
 * opaque origin, written `null`, which cannot be named as a target.
 */
export const targetOf = (origin: string): string => (origin === 'null' ? '*' : origin)
