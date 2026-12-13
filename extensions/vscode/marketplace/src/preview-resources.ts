import { readExportTheme } from '@language/cli/export-theme'
import { localFiles, resourceType } from '@language/cli/local-files'
import { deckCssFiles } from '@language/core/lang/css/deck-css'
import { text, walk } from '@language/core/lang/tree'
import { buildDeck, shownDeck } from '@language/core/model/deck'
import { admitCssText, decodeCssFile } from '@language/io/public/deck-css-files'
import { folderPath } from '@language/render/html'
import { styleUrls } from '@language/render/styles/css-images'

const MAX_IMAGES = 100
const MAX_IMAGE_BYTES = 16 * 1024 * 1024

export interface PreviewResources {
  /** Pictures to send now: all of them, or with an `ImageStore` only those the Webview lacks. */
  images: [string, string][]
  /**
   * With an `ImageStore`: every picture the deck uses, sent or still to come. The Webview keeps
   * those it already holds and drops the rest.
   */
  imageKeys?: string[]
  /** Pictures in `imageKeys` still to come, which `remaining` reads. */
  pendingImages?: string[]
  /** The style sheets the deck's `css:` names, by path in its folder (LANG-002). */
  cssFiles?: [string, string][]
  theme?: { text: [string, string][]; assets: [string, string][] }
  /** Paths in the deck's folder whose changes redraw the preview; a theme folder ends in `/`. */
  watched: string[]
  problem?: string
  /** The versions of `images`, for `ImageStore.commit` once they are posted. */
  sent?: [string, string][]
  /**
   * Reads the pictures in `pendingImages` and checks the others the Webview holds, returning
   * those to send, the deck's pictures as delivered, and all the snapshot's problems.
   */
  remaining?: (current?: () => boolean) => Promise<ImageDelivery>
}

export interface ImageDelivery {
  images: [string, string][]
  imageKeys: string[]
  sent: [string, string][]
  problem?: string
}

interface CachedImage {
  /** The file's identity, size and times when it was read (see `readImage`). */
  stamp: string
  url: string
  bytes: number
}

/**
 * What one preview remembers about its pictures between edits: data URLs encoded once per file
 * version, and the version of each picture its Webview holds now.
 */
export class ImageStore {
  readonly cache = new Map<string, CachedImage>()
  readonly sent = new Map<string, string>()
  /** A reloaded Webview holds nothing yet. */
  reset() {
    this.sent.clear()
  }
  /** Record what a posted message gave the Webview, which keeps only `keys`. */
  commit(keys: readonly string[], sent: readonly [string, string][]) {
    const kept = new Set(keys)
    for (const name of this.sent.keys()) if (!kept.has(name)) this.sent.delete(name)
    for (const [name, stamp] of sent) this.sent.set(name, stamp)
  }
}

export interface ResourceOptions {
  /** The unsaved text of a style sheet open in an editor, by its path in the deck's folder. */
  openText?: (path: string) => string | undefined
  /**
   * The preview's pictures: unchanged files are not read or encoded again, pictures the Webview
   * holds are not sent again, and those of slide `page` and the deck's CSS come first.
   */
  store?: ImageStore
  /** The shown slide (without `skip: true` pages) whose pictures are sent with the snapshot. */
  page?: number
}

/** The local pictures a CSS text names, as paths in the deck's folder. */
function cssPictures(css: string): string[] {
  if (!/url\(/i.test(css)) return []
  try {
    return styleUrls(css).flatMap(({ value }) => {
      const path = folderPath(value)
      return path && resourceType(path)?.startsWith('image/') ? [path] : []
    })
  } catch {
    return []
  }
}

/** Send only bounded resources referenced by this document through the public CLI's reader. */
export async function releaseResources(
  source: string,
  path?: string,
  options: ResourceOptions = {},
): Promise<PreviewResources> {
  if (!path) return { images: [], watched: [] }
  const reader = await localFiles(path)
  const errors: string[] = []
  // The style sheets `css:` names, read as `koma export` reads them (LANG-002).
  const sheets = deckCssFiles(source)
  const cssFiles = new Map<string, string>()
  for (const sheet of sheets) {
    const open = options.openText?.(sheet)
    const css =
      open === undefined
        ? await reader
            .readStyle(sheet)
            .then(({ bytes }) => decodeCssFile(new Uint8Array(bytes)))
            .catch(() => undefined)
        : admitCssText(open)
    if (css === undefined) errors.push(`${sheet}: style sheet unavailable`)
    else cssFiles.set(sheet, css)
  }
  const deck = buildDeck(source, undefined, sheets.length ? { cssFiles } : {})
  const references = new Set<string>()
  const styles = new Set<string>()
  /** The pictures each slide draws itself: its `img` elements and its page CSS. */
  const own = new Map<object, string[]>()
  for (const slide of deck.slides) {
    const names: string[] = []
    walk(slide.content.root, (node) => {
      if (node.head === 'img') {
        const name = folderPath(text(node, 'src') ?? '')
        if (name && resourceType(name)?.startsWith('image/')) names.push(name)
      }
      return undefined
    })
    for (const name of names) references.add(name)
    own.set(slide, slide.css?.page ? [...names, ...cssPictures(slide.css.page)] : names)
    if (slide.css?.document) styles.add(slide.css.document)
    if (slide.css?.page) styles.add(slide.css.page)
  }
  // Pictures the deck's and its pages' CSS name, `css:` files included, as `url(...)`.
  const deckCss = new Set<string>()
  for (const slide of deck.slides)
    if (slide.css?.document) for (const name of cssPictures(slide.css.document)) deckCss.add(name)
  for (const css of styles) for (const name of cssPictures(css)) references.add(name)
  const names = [...references].slice(0, MAX_IMAGES)
  const store = options.store ?? new ImageStore()
  for (const name of store.cache.keys()) if (!references.has(name)) store.cache.delete(name)
  // The shown slide's pictures and the deck's CSS pictures come with the snapshot; the rest
  // follow. Without a store or a page, every picture comes with the snapshot.
  const shown = options.store && options.page !== undefined ? shownDeck(deck).slides : undefined
  const first = shown
    ? new Set([...deckCss, ...(own.get(shown[Math.min(options.page ?? 0, shown.length - 1)] ?? {}) ?? [])])
    : undefined
  const now = first ? names.filter((name) => first.has(name)) : names
  const later = first ? names.filter((name) => !first.has(name)) : []
  let bytes = 0
  let limited = false
  /** Reads `list` in order within the bounds; what the Webview lacks is returned to send. */
  const deliver = async (list: string[], errors: string[], current: () => boolean = () => true) => {
    const images: [string, string][] = []
    const stamps: [string, string][] = []
    const kept: string[] = []
    for (const name of list) {
      if (limited || !current()) break
      let image: CachedImage
      try {
        image = await encoded(reader, store, name)
      } catch {
        errors.push(`${name}: image unavailable`)
        continue
      }
      bytes += image.bytes
      if (bytes > MAX_IMAGE_BYTES) {
        errors.push('The image preview size limit was reached.')
        limited = true
        break
      }
      kept.push(name)
      if (store.sent.get(name) === image.stamp) continue
      images.push([name, image.url])
      stamps.push([name, image.stamp])
    }
    return { images, stamps, kept }
  }
  const delivered = await deliver(now, errors)
  const theme = await readExportTheme(reader, source).catch(() => {
    errors.push('The local theme could not be read.')
    return undefined
  })
  // A theme folder is watched whole: its theme.koma and the sheets and pictures beside it.
  const reference = deck.themeFolder?.replace(/\/+$/, '')
  const folder =
    reference && /\.koma$/i.test(reference) ? reference.replace(/\/?[^/]*$/, '') : reference
  const themeWatch = reference ? [folder ? `${folder}/` : reference] : []
  const watchedPaths = [...new Set([...sheets, ...references, ...themeWatch])]
  if (!options.store)
    return {
      images: delivered.images,
      ...(sheets.length ? { cssFiles: [...cssFiles] } : {}),
      ...(theme ? { theme } : {}),
      watched: watchedPaths,
      ...(errors.length ? { problem: errors.join('\n') } : {}),
    }
  const snapshotErrors = [...errors]
  return {
    images: delivered.images,
    imageKeys: [...delivered.kept, ...later],
    pendingImages: later.filter((name) => !store.sent.has(name)),
    sent: delivered.stamps,
    ...(sheets.length ? { cssFiles: [...cssFiles] } : {}),
    ...(theme ? { theme } : {}),
    watched: watchedPaths,
    ...(errors.length ? { problem: errors.join('\n') } : {}),
    ...(later.length
      ? {
          remaining: async (current: () => boolean = () => true): Promise<ImageDelivery> => {
            const problems = [...snapshotErrors]
            const rest = await deliver(later, problems, current)
            return {
              images: rest.images,
              imageKeys: [...delivered.kept, ...rest.kept],
              sent: rest.stamps,
              ...(problems.length ? { problem: problems.join('\n') } : {}),
            }
          },
        }
      : {}),
  }
}

/** A picture's data URL, encoded again only when the file changed since it was last read. */
async function encoded(
  reader: Awaited<ReturnType<typeof localFiles>>,
  store: ImageStore,
  name: string,
): Promise<CachedImage> {
  const previous = store.cache.get(name)
  const read = await reader.readImage(name, previous?.stamp ?? '')
  if (!read.bytes) {
    if (previous) return previous
    throw Error('Image is unavailable')
  }
  const image = {
    stamp: read.stamp,
    url: `data:${resourceType(name)};base64,${Buffer.from(read.bytes).toString('base64')}`,
    bytes: read.bytes.byteLength,
  }
  store.cache.set(name, image)
  return image
}
