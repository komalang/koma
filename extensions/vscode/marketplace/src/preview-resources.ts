import { readExportTheme } from '@language/cli/export-theme'
import { localFiles, resourceType } from '@language/cli/local-files'
import { deckCssFiles } from '@language/core/lang/css/deck-css'
import { text, walk } from '@language/core/lang/tree'
import { buildDeck } from '@language/core/model/deck'
import { admitCssText, decodeCssFile } from '@language/io/public/deck-css-files'
import { folderPath } from '@language/render/html'
import { styleUrls } from '@language/render/styles/css-images'

const MAX_IMAGES = 100
const MAX_IMAGE_BYTES = 16 * 1024 * 1024

export interface PreviewResources {
  images: [string, string][]
  /** The style sheets the deck's `css:` names, by path in its folder (LANG-002). */
  cssFiles?: [string, string][]
  theme?: { text: [string, string][]; assets: [string, string][] }
  /** Paths in the deck's folder whose changes redraw the preview; a theme folder ends in `/`. */
  watched: string[]
  problem?: string
}

export interface ResourceOptions {
  /** The unsaved text of a style sheet open in an editor, by its path in the deck's folder. */
  openText?: (path: string) => string | undefined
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
  for (const slide of deck.slides) {
    walk(slide.content.root, (node) => {
      if (node.head === 'img') {
        const name = folderPath(text(node, 'src') ?? '')
        if (name && resourceType(name)?.startsWith('image/')) references.add(name)
      }
      return undefined
    })
    if (slide.css?.document) styles.add(slide.css.document)
    if (slide.css?.page) styles.add(slide.css.page)
  }
  // Pictures the deck's and its pages' CSS name, `css:` files included, as `url(...)`.
  for (const css of styles) for (const name of cssPictures(css)) references.add(name)
  const images: [string, string][] = []
  let bytes = 0
  for (const name of [...references].slice(0, MAX_IMAGES)) {
    try {
      const { bytes: image } = await reader.read(name)
      bytes += image.byteLength
      if (bytes > MAX_IMAGE_BYTES) {
        errors.push('The image preview size limit was reached.')
        break
      }
      images.push([name, `data:${resourceType(name)};base64,${image.toString('base64')}`])
    } catch {
      errors.push(`${name}: image unavailable`)
    }
  }
  const theme = await readExportTheme(reader, source).catch(() => {
    errors.push('The local theme could not be read.')
    return undefined
  })
  // A theme folder is watched whole: its theme.koma and the sheets and pictures beside it.
  const reference = deck.themeFolder?.replace(/\/+$/, '')
  const folder =
    reference && /\.koma$/i.test(reference) ? reference.replace(/\/?[^/]*$/, '') : reference
  const themeWatch = reference ? [folder ? `${folder}/` : reference] : []
  return {
    images,
    ...(sheets.length ? { cssFiles: [...cssFiles] } : {}),
    ...(theme ? { theme } : {}),
    watched: [...new Set([...sheets, ...references, ...themeWatch])],
    ...(errors.length ? { problem: errors.join('\n') } : {}),
  }
}
