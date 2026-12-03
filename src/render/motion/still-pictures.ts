import {
  type AnimatedPicture,
  animatedPicture,
  gifNeedsMore,
} from '../../core/model/resources/animated-picture'

/**
 * Animated pictures held on their first frame (LANG-034). A GIF, APNG or animated WebP plays on
 * the canvas, in presentation and in HTML; thumbnails and previews, PDF, and any view while the
 * system asks for reduced motion show the first frame instead. The first frame is drawn once per
 * picture into a PNG, which takes the picture's place until the view lets it play again.
 */

/** How much of a picture's head is read first: enough to tell an APNG or an animated WebP. */
const HEAD = 64 * 1024
/** The longest side a first frame is drawn at, in pixels. */
const FRAME_MAX = 2048
/**
 * How many pictures are remembered at once, the least recently used forgotten first: animated
 * ones, which keep a frame, and the rest, kept apart so many stills do not push animations out.
 */
const ANIMATIONS_KEPT = 64
const OTHERS_KEPT = 256

/** A picture's bytes, read as far as needed: its first `n` bytes, or the whole of it. */
interface Bytes {
  size: number
  head(n: number): Promise<Uint8Array>
  whole(): Promise<Blob>
}

/** The bytes of a data URL's payload, base64 or percent-escaped, up to `limit` of them. */
function payloadBytes(payload: string, base64: boolean, limit = Infinity): Uint8Array<ArrayBuffer> {
  if (base64) {
    const chars = limit === Infinity ? payload.length : Math.ceil(limit / 3) * 4
    const text = atob(payload.slice(0, chars).replace(/=+$/, ''))
    return Uint8Array.from(text.slice(0, limit), (char) => char.charCodeAt(0))
  }
  const out: number[] = []
  for (let i = 0; i < payload.length && out.length < limit; i++) {
    const char = payload.charAt(i)
    if (char === '%' && /^[0-9a-f]{2}$/i.test(payload.slice(i + 1, i + 3))) {
      out.push(Number.parseInt(payload.slice(i + 1, i + 3), 16))
      i += 2
    } else out.push(char.charCodeAt(0) & 0xff)
  }
  return Uint8Array.from(out)
}

/** A picture's bytes: a data URL is read in place, as far as asked; anything else fetched. */
async function bytesOf(url: string): Promise<Bytes | undefined> {
  const data = /^data:([^,;]*)((?:;[^,;]*)*),/s.exec(url)
  if (data) {
    const type = data[1] ?? ''
    // An SVG or text does not move; anything else is read for what its bytes are.
    if (/svg|^text\//i.test(type)) return undefined
    const base64 = /;base64$/i.test(data[2] ?? '')
    const payload = url.slice(data[0].length)
    return {
      size: base64 ? Math.floor((payload.replace(/=+$/, '').length * 3) / 4) : payload.length,
      head: async (n) => payloadBytes(payload, base64, n),
      whole: async () => new Blob([payloadBytes(payload, base64)], { type }),
    }
  }
  const response = await fetch(url).catch(() => undefined)
  if (!response?.ok) return undefined
  const blob = await response.blob()
  return {
    size: blob.size,
    head: async (n) => new Uint8Array(await blob.slice(0, n).arrayBuffer()),
    whole: async () => blob,
  }
}

/**
 * The kind of animation a picture's bytes hold: its head tells a PNG or WebP; a GIF is read on,
 * a part at a time, until its second frame begins or it ends.
 */
async function kindOf(bytes: Bytes): Promise<AnimatedPicture | undefined> {
  let n = HEAD
  let head = await bytes.head(n)
  while (gifNeedsMore(head) && n < bytes.size) {
    n *= 4
    head = await bytes.head(n)
  }
  return animatedPicture(head)
}

/** What is known of a picture: whether it moves, and, once asked for, its first frame. */
interface Look {
  kind: AnimatedPicture | undefined
  bytes: Bytes | undefined
  frame?: Promise<Blob | undefined>
  /** The frame's object URL, made once, and revoked when the picture is forgotten. */
  url?: Promise<string | undefined>
}

/** The pictures looked at, by their URL, least recently used first. */
const looked = new Map<string, Promise<Look>>()
/** Those of them known to move. */
const animatedKeys = new Set<string>()

/**
 * How many held pictures show each frame URL. A frame is revoked only once its picture is
 * forgotten and nothing shows it; a held picture that is dropped without being let go of gives
 * its frame up when it is collected.
 */
const uses = new Map<string, number>()
/** Frame URLs of forgotten pictures, revoked once nothing shows them. */
const retired = new Set<string>()
/** Revokes a retired frame nothing shows, after the work now running has taken what it needs. */
const sweep = (frame: string) =>
  setTimeout(() => {
    if (!retired.has(frame) || uses.has(frame)) return
    retired.delete(frame)
    URL.revokeObjectURL(frame)
  }, 0)
const use = (frame: string) => uses.set(frame, (uses.get(frame) ?? 0) + 1)
const release = (frame: string) => {
  const left = (uses.get(frame) ?? 1) - 1
  if (left > 0) uses.set(frame, left)
  else {
    uses.delete(frame)
    if (retired.has(frame)) sweep(frame)
  }
}
const collected =
  typeof FinalizationRegistry === 'function' ? new FinalizationRegistry<string>(release) : undefined

/** Forgets one picture; its frame is revoked once nothing shows it. */
function forget(key: string) {
  const look = looked.get(key)
  looked.delete(key)
  animatedKeys.delete(key)
  void look?.then((known) =>
    known.url?.then((frame) => {
      if (!frame) return
      retired.add(frame)
      sweep(frame)
    }),
  )
}

/** Forgets every picture looked at (LANG-034). */
export function forgetPictures() {
  for (const key of [...looked.keys()]) forget(key)
}

/** Forgets the least recently used pictures past what is kept, animations and others apart. */
function trim() {
  const oldest = (animated: boolean) => {
    for (const key of looked.keys()) if (animatedKeys.has(key) === animated) return key
    return undefined
  }
  while (looked.size - animatedKeys.size > OTHERS_KEPT) {
    const key = oldest(false)
    if (key === undefined) break
    forget(key)
  }
  while (animatedKeys.size > ANIMATIONS_KEPT) {
    const key = oldest(true)
    if (key === undefined) break
    forget(key)
  }
}

/** What is known of the picture at `url`, read once and remembered. */
function lookAt(url: string): Promise<Look> {
  const known = looked.get(url)
  if (known) {
    // Used again: last to be forgotten.
    looked.delete(url)
    looked.set(url, known)
    return known
  }
  const work = (async (): Promise<Look> => {
    const bytes = await bytesOf(url)
    const kind = bytes ? await kindOf(bytes) : undefined
    return { kind, bytes: kind ? bytes : undefined }
  })().catch((): Look => ({ kind: undefined, bytes: undefined }))
  looked.set(url, work)
  void work.then((look) => {
    if (look.kind && looked.get(url) === work) {
      animatedKeys.add(url)
      trim()
    }
  })
  trim()
  return work
}

/** The kind of animation the picture at `url` holds, or undefined for a still (LANG-034). */
export const pictureKind = (url: string) => lookAt(url).then((look) => look.kind)

/** The first frame of an animated picture, as a PNG, made once. */
async function frameOf(look: Look): Promise<Blob | undefined> {
  if (!look.kind || !look.bytes) return undefined
  look.frame ??= look.bytes
    .whole()
    .then(framePng)
    .catch(() => undefined)
  return look.frame
}

/** An animated picture's first frame as an object URL, for views; undefined for a still. */
export async function firstFrame(url: string): Promise<string | undefined> {
  const look = await lookAt(url)
  if (!look.kind) return undefined
  look.url ??= frameOf(look).then((png) => (png ? URL.createObjectURL(png) : undefined))
  return look.url
}

/** A blob as a data URL. */
const dataUrlOf = (blob: Blob) =>
  new Promise<string | undefined>((resolve) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result))
    reader.onerror = () => resolve(undefined)
    reader.readAsDataURL(blob)
  })

/** An animated picture: what kind of animation it is, and its first frame as a PNG data URL. */
export interface PictureMotion {
  kind: AnimatedPicture
  still: string
}

/**
 * An animated picture's kind and first frame as a data URL, for files that carry it, as HTML
 * and PowerPoint do; undefined for a still.
 */
export async function pictureMotion(url: string): Promise<PictureMotion | undefined> {
  const look = await lookAt(url)
  if (!look.kind) return undefined
  const png = await frameOf(look)
  const still = png && (await dataUrlOf(png))
  return still?.startsWith('data:image/png') ? { kind: look.kind, still } : undefined
}

/**
 * An animated picture's first frame, as a PNG: a decoded bitmap of an animation is its first
 * frame (the HTML standard's "default image"), drawn no larger than FRAME_MAX on its longer side.
 * Anything but a PNG back, as a canvas too large to draw gives, is no frame.
 */
async function framePng(blob: Blob): Promise<Blob | undefined> {
  const bitmap = await createImageBitmap(blob)
  try {
    const scale = Math.min(1, FRAME_MAX / Math.max(bitmap.width, bitmap.height, 1))
    const width = Math.max(1, Math.round(bitmap.width * scale))
    const height = Math.max(1, Math.round(bitmap.height * scale))
    const png = await (typeof OffscreenCanvas === 'function'
      ? offscreenPng(bitmap, width, height)
      : canvasPng(bitmap, width, height))
    return png && png.type === 'image/png' && png.size > 0 ? png : undefined
  } finally {
    bitmap.close()
  }
}

async function offscreenPng(bitmap: ImageBitmap, width: number, height: number) {
  const canvas = new OffscreenCanvas(width, height)
  const context = canvas.getContext('2d')
  if (!context) return undefined
  context.drawImage(bitmap, 0, 0, width, height)
  return canvas.convertToBlob({ type: 'image/png' })
}

function canvasPng(bitmap: ImageBitmap, width: number, height: number) {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const context = canvas.getContext('2d')
  if (!context) return Promise.resolve(undefined)
  context.drawImage(bitmap, 0, 0, width, height)
  return new Promise<Blob | undefined>((resolve) =>
    canvas.toBlob((png) => resolve(png ?? undefined), 'image/png'),
  )
}

/** What a held picture showed, and the still put in its place. */
const held = new WeakMap<HTMLImageElement, { animated: string; still: string }>()
/** A picture no longer shows the frame it was held on. */
function letGo(img: HTMLImageElement, frame: string) {
  held.delete(img)
  collected?.unregister(img)
  release(frame)
}
/** Each picture's latest hold or release: an older one still working gives way to it. */
const turns = new WeakMap<HTMLImageElement, number>()

/**
 * Holds every animated picture in `root` on its first frame, or, with `still` false, lets the
 * held ones play again. A picture redrawn since it was held is looked at afresh, and a hold still
 * working when a later call asks otherwise does nothing. Settles once every picture in `root`
 * shows what it should.
 */
export async function holdPictures(root: ParentNode, still: boolean): Promise<void> {
  const pictures = [...root.querySelectorAll<HTMLImageElement>('img[src]')]
  await Promise.all(
    pictures.map(async (img) => {
      const turn = (turns.get(img) ?? 0) + 1
      turns.set(img, turn)
      const shown = img.getAttribute('src') ?? ''
      const record = held.get(img)
      const holding = record !== undefined && shown === record.still
      if (record && !holding) letGo(img, record.still)
      if (!still) {
        if (holding) {
          img.setAttribute('src', record.animated)
          letGo(img, record.still)
        }
        return
      }
      if (holding || shown.startsWith('data:image/svg')) return
      const frame = await firstFrame(img.src)
      // Asked otherwise since, or drawn again while the frame was worked out.
      if (!frame || turns.get(img) !== turn || img.getAttribute('src') !== shown) return
      held.set(img, { animated: shown, still: frame })
      use(frame)
      collected?.register(img, frame, img)
      img.setAttribute('src', frame)
      await img.decode().catch(() => undefined)
    }),
  )
}

/** The query for a system that asks for less motion. */
const REDUCED = '(prefers-reduced-motion: reduce)'

/** Whether the system asks for reduced motion (LANG-034). */
export const reducedMotion = () => typeof matchMedia === 'function' && matchMedia(REDUCED).matches

/** Calls `change` whenever the system's reduced-motion setting changes; returns the unsubscribe. */
export function onReducedMotion(change: (reduced: boolean) => void): () => void {
  if (typeof matchMedia !== 'function') return () => {}
  const query = matchMedia(REDUCED)
  const listener = () => change(query.matches)
  query.addEventListener('change', listener)
  return () => query.removeEventListener('change', listener)
}
