/**
 * The bundled presentation importers (IO-013, IO-014): PowerPoint and OpenDocument. Each is told
 * apart by the entries its archive lists, and its reader, with JSZip, loads only when a file is
 * read, so neither weighs on the app's first page nor on `koma`'s start. A reader's failure that
 * is not already a refusal becomes one, so a damaged file is an error and never a crash.
 */
import type { ImportProbe, KomaImporter } from './importer'
import { ImportError, type ImportedDeck } from './ir'

// The first bytes of an OLE compound file: what an encrypted `.pptx` is (IO-015).
const OLE = [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]
const ODP_MEDIA_TYPE = 'application/vnd.oasis.opendocument.presentation'

async function refusing(name: string, read: () => Promise<ImportedDeck>): Promise<ImportedDeck> {
  try {
    return await read()
  } catch (error) {
    if (error instanceof ImportError) throw error
    throw new ImportError('unreadable', `${name} cannot be read: ${(error as Error).message}`)
  }
}

export const pptxImporter: KomaImporter = {
  id: 'pptx',
  label: 'PowerPoint',
  extensions: ['.pptx'],
  mediaTypes: ['application/vnd.openxmlformats-officedocument.presentationml.presentation'],
  // An encrypted file is taken by its name, so reading it can say why it cannot be imported.
  detect: (probe: ImportProbe) =>
    !!probe.zipEntries()?.includes('ppt/presentation.xml') ||
    (probe.extension === '.pptx' && probe.startsWith(OLE)),
  read: (input) =>
    refusing(input.name, async () => (await import('./readers/pptx')).readPptx(input)),
}

export const odpImporter: KomaImporter = {
  id: 'odp',
  label: 'OpenDocument presentation',
  extensions: ['.odp'],
  mediaTypes: [ODP_MEDIA_TYPE],
  detect(probe: ImportProbe) {
    const entries = probe.zipEntries()
    if (!entries?.includes('content.xml')) return false
    if (probe.extension === '.odp') return true
    // ODF stores its `mimetype` first and uncompressed, so its media type is in the first bytes.
    const head = new TextDecoder().decode(probe.bytes.subarray(30, 38 + ODP_MEDIA_TYPE.length))
    return head === `mimetype${ODP_MEDIA_TYPE}`
  },
  read: (input) => refusing(input.name, async () => (await import('./readers/odp')).readOdp(input)),
}
