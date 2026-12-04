/**
 * The folder a deck keeps its pictures in (AST-001): where a picture newly brought into the deck
 * is copied, so it sits with the ones already there rather than in a folder of its own.
 */
import { readWritten } from '../../lang/text'
import { text, walk } from '../../lang/tree'

/** Where new pictures go when the deck has none in a folder yet. */
const DEFAULT_PICTURE_FOLDER = 'assets'

/**
 * The folder of a local picture reference, from the deck's folder, or undefined for one that is
 * not a file in a folder under it: a web or data address, an absolute path, a path that leaves
 * the deck's folder, or a file next to the deck itself.
 */
export function pictureReferenceFolder(reference: string): string | undefined {
  const path = reference.split(/[?#]/)[0]?.trim() ?? ''
  if (path === '' || /^[a-z][a-z\d+.-]*:/i.test(path) || /^[/\\]/.test(path)) return undefined
  const parts = path
    .split('/')
    .filter((part) => part !== '' && part !== '.')
    .map((part) => {
      try {
        return decodeURIComponent(part)
      } catch {
        return part
      }
    })
  if (parts.length < 2) return undefined
  const folder = parts.slice(0, -1)
  // Read after decoding, as the files are named: no part leaves the deck's folder, hides, names a
  // package folder or carries a separator, drive colon or control character (as the local server).
  if (folder.some((part) => !SAFE_PART.test(part) || part === 'node_modules')) return undefined
  return folder.join('/')
}

/** A folder name new pictures may go into: not `.` or `..`, no leading dot, no `\`, `:` or controls. */
// biome-ignore lint/suspicious/noControlCharactersInRegex: control characters are what it rejects.
const SAFE_PART = /^(?!\.)[^\\/:\u0000-\u001f\u007f]+$/

/**
 * The folder holding most of the pictures `references` names, in the order they are written; a
 * tie goes to the folder used first. With none in a folder, `assets` (AST-001).
 */
export function pictureFolderOf(references: Iterable<string>): string {
  const counts = new Map<string, number>()
  for (const reference of references) {
    const folder = pictureReferenceFolder(reference)
    if (folder !== undefined) counts.set(folder, (counts.get(folder) ?? 0) + 1)
  }
  let best = DEFAULT_PICTURE_FOLDER
  let most = 0
  // A Map keeps first-use order, so only a strictly larger count replaces an earlier folder.
  for (const [folder, count] of counts)
    if (count > most) {
      best = folder
      most = count
    }
  return best
}

/** The pictures a deck's text shows, as written, in order: figures, picture lines and PDF figures. */
export function pictureReferences(source: string): string[] {
  const found: string[] = []
  walk(readWritten(source).tree, (node) => {
    if (node.head !== 'img') return undefined
    const reference = text(node, 'src')
    if (reference) found.push(reference)
    return undefined
  })
  return found
}

/** The folder new pictures of the deck written as `source` go into (AST-001). */
export const pictureFolder = (source: string): string => pictureFolderOf(pictureReferences(source))
