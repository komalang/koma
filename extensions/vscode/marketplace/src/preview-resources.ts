import { readExportTheme } from '@language/cli/export-theme'
import { localFiles, resourceType } from '@language/cli/local-files'
import { text, walk } from '@language/core/lang/tree'
import { buildDeck } from '@language/core/model/deck'
import { folderPath } from '@language/render/html'

/** Send only bounded resources referenced by this document through the public CLI's reader. */
export async function releaseResources(source: string, path?: string) {
  const images: [string, string][] = []
  if (!path) return { images }
  const reader = await localFiles(path)
  const references = new Set<string>()
  for (const slide of buildDeck(source, undefined).slides) {
    walk(slide.content.root, (node) => {
      if (node.head === 'img') {
        const name = folderPath(text(node, 'src') ?? '')
        if (name && resourceType(name)?.startsWith('image/')) references.add(name)
      }
      return undefined
    })
  }
  let bytes = 0
  const errors: string[] = []
  for (const name of [...references].slice(0, 100)) {
    try {
      const { bytes: image } = await reader.read(name)
      bytes += image.byteLength
      if (bytes > 16 * 1024 * 1024) {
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
  return { images, theme, ...(errors.length ? { problem: errors.join('\n') } : {}) }
}
