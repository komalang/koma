/**
 * What an OpenDocument presentation's styles say that its import keeps (IO-014): the marks of
 * text styles, which list styles are numbered, and the page size of a master page.
 */
import type { ImportedRun } from '../ir'
import { attr, child, descendants, elements, is, type XmlElement } from '../xml'
import { lengthMm } from './common'

export const TEXT = 'urn:oasis:names:tc:opendocument:xmlns:text:1.0'
const FO = 'urn:oasis:names:tc:opendocument:xmlns:xsl-fo-compatible:1.0'
const STYLE = 'urn:oasis:names:tc:opendocument:xmlns:style:1.0'

export type Marks = Pick<ImportedRun, 'bold' | 'italic' | 'underline' | 'strike'>

function marksOf(properties: XmlElement): Marks {
  const underline = attr(properties, 'text-underline-style', STYLE)
  const strike = attr(properties, 'text-line-through-style', STYLE)
  return {
    ...(attr(properties, 'font-weight', FO) === 'bold' ? { bold: true } : {}),
    ...(attr(properties, 'font-style', FO) === 'italic' ? { italic: true } : {}),
    ...(underline && underline !== 'none' ? { underline: true } : {}),
    ...(strike && strike !== 'none' ? { strike: true } : {}),
  }
}

/** Text styles by name: the marks each sets, read from its `style:text-properties`. */
export function textStyles(...roots: (XmlElement | undefined)[]): Map<string, Marks> {
  const styles = new Map<string, Marks>()
  for (const root of roots)
    for (const style of descendants(root, STYLE, 'style')) {
      const name = attr(style, 'name', STYLE)
      const properties = child(style, STYLE, 'text-properties')
      if (name && properties) styles.set(name, marksOf(properties))
    }
  return styles
}

/** The list styles whose first level is numbered. */
export function orderedListStyles(...roots: (XmlElement | undefined)[]): Set<string> {
  const ordered = new Set<string>()
  for (const root of roots)
    for (const style of descendants(root, TEXT, 'list-style')) {
      const first = elements(style).find((level) => attr(level, 'level', TEXT) === '1')
      const name = attr(style, 'name', STYLE)
      if (name && is(first, TEXT, 'list-level-style-number')) ordered.add(name)
    }
  return ordered
}

/** The page size in millimetres, from the page layout of the first page's master. */
export function pageSize(styles: XmlElement | undefined, master: string | undefined) {
  const masters = descendants(styles, STYLE, 'master-page')
  const layoutName = attr(
    masters.find((m) => attr(m, 'name', STYLE) === master) ?? masters[0],
    'page-layout-name',
    STYLE,
  )
  const layouts = descendants(styles, STYLE, 'page-layout')
  const layout = layouts.find((l) => attr(l, 'name', STYLE) === layoutName) ?? layouts[0]
  const properties = child(layout, STYLE, 'page-layout-properties')
  const width = lengthMm(attr(properties, 'page-width', FO))
  const height = lengthMm(attr(properties, 'page-height', FO))
  return width > 0 && height > 0 ? { width, height } : undefined
}
