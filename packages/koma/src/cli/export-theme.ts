/**
 * The selected theme folder of a deck as the export page reads it (CLI-007): its theme document and
 * the files beside it, read through a bounded file reader. Shared by `koma export` and the
 * VS Code preview so both draw a deck's theme from the same inputs.
 */
import { buildDeck } from '../core/model/deck'
import { MAX_DOCUMENT_BYTES } from '../io/public/document-assets'
import { resourceType } from './local-files'

/** Serializable folder inputs; the browser applies the shared theme validator. */
export interface ExportThemeFiles {
  text: [string, string][]
  assets: [string, string][]
}

/** A deck's files as the export reads them: its own folder, or a package's members. */
export interface ExportFiles {
  name: string
  read(path: string): Promise<{ bytes: Buffer }>
  readTable(path: string): Promise<{ bytes: Buffer }>
  /** A style sheet the deck's `css:` names (LANG-002). */
  readStyle(path: string): Promise<{ bytes: Buffer }>
  readTheme(path: string): Promise<{ bytes: Buffer }>
  list(): Promise<string[]>
}

export async function readExportTheme(
  files: Pick<ExportFiles, 'read' | 'readTheme' | 'list'>,
  source: string,
): Promise<ExportThemeFiles | undefined> {
  const reference = buildDeck(source, undefined).themeFolder
  if (!reference) return undefined
  const fileTheme = /\.koma$/i.test(reference)
  if (fileTheme && reference.split('/').at(-1) !== 'theme.koma')
    throw new Error(`${reference}: theme documents must be named theme.koma`)
  const folder = fileTheme ? reference.slice(0, Math.max(0, reference.lastIndexOf('/'))) : reference
  const sourcePath = fileTheme ? reference : `${folder}/theme.koma`
  const theme: ExportThemeFiles = { text: [], assets: [] }
  let size = 0
  try {
    const { bytes } = await files.readTheme(sourcePath)
    size += bytes.length
    theme.text.push(['theme.koma', new TextDecoder('utf-8', { fatal: true }).decode(bytes)])
  } catch (error) {
    if (fileTheme || (error as NodeJS.ErrnoException).code !== 'ENOENT') throw error
  }
  const prefix = folder ? `${folder}/` : ''
  for (const path of await files.list()) {
    if (!path.startsWith(prefix) || path === sourcePath) continue
    const name = path.slice(prefix.length)
    // Only the explicitly selected Koma theme is supplied as the theme source; the theme's
    // `layouts/` folder is not read (THM-002).
    if (/\.koma$/i.test(name) || name.startsWith('layouts/')) continue
    const { bytes } = await files.read(path)
    size += bytes.length
    if (size > MAX_DOCUMENT_BYTES) throw new Error(`${reference}: theme exceeds the size limit`)
    if (/\.(css|json)$/i.test(name))
      theme.text.push([name, new TextDecoder('utf-8', { fatal: true }).decode(bytes)])
    else theme.assets.push([name, `data:${resourceType(path)};base64,${bytes.toString('base64')}`])
  }
  return theme
}
