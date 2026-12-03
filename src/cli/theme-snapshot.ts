import { createHash } from 'node:crypto'
import { setKomaSetting } from '../core/lang/settings'
import { readWritten } from '../core/lang/text'
import { buildDeck } from '../core/model/deck'
import { createThemeSnapshot, verifyThemeSnapshot } from '../io/public/theme-snapshot'
import { type AppSource, exportInBrowser } from './browser'
import { localFiles } from './local-files'
import { ThemeFreezeConflict } from './theme-freeze-conflict'

export interface FrozenTheme {
  reference: string
  digest: string
  version: string
  changed: boolean
  files: number
}

const version = (bytes: Uint8Array) => createHash('sha256').update(bytes).digest('hex')

/** Explicit operation: validate closure, prepare/read back immutable copies, then CAS one setting. */
export async function freezeTheme(
  file: string,
  app: AppSource,
  expectedVersion?: string,
): Promise<FrozenTheme> {
  const files = await localFiles(file)
  const original = await files.read(files.name)
  if (expectedVersion !== undefined && expectedVersion !== original.version)
    throw new ThemeFreezeConflict('Document digest does not match --if-digest', original.version)
  const source = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(original.bytes)
  if (files.name === 'theme.koma') throw Error('A theme document cannot freeze itself')
  if (
    readWritten(source).findings.some((finding) =>
      ['duplicate-setting', 'bad-yaml', 'unclosed-settings', 'misplaced-scoped-block'].includes(
        finding.code,
      ),
    )
  )
    throw Error('Ambiguous document settings cannot be frozen')
  const reference = buildDeck(source, undefined).themeFolder
  if (!reference || (reference !== 'theme.koma' && !reference.endsWith('/theme.koma')))
    throw Error('Theme freezing requires an explicit local theme.koma reference')
  const result = await exportInBrowser({ file, text: source, reference, to: 'theme-package' }, app)
  if (!('themeFiles' in result)) throw Error('Theme closure could not be validated')
  const snapshot = await createThemeSnapshot(reference, result.themeFiles)
  const change = setKomaSetting(source, 'theme', snapshot.reference)
  if (!change && reference !== snapshot.reference.replace(/^\.\//, ''))
    throw Error('The theme setting could not be changed safely')
  const next = change
    ? source.slice(0, change.from) + change.insert + source.slice(change.to)
    : source
  const copied = await files.createThemeSnapshot(snapshot.files)
  await verifyThemeSnapshot(snapshot.reference, copied)
  // External changes to any selected dependency invalidate this preparation.
  for (const item of result.themeFiles) {
    const current =
      item.path.endsWith('/theme.koma') || item.path === 'theme.koma'
        ? await files.readTheme(item.path)
        : await files.read(item.path)
    if (current.version !== version(item.bytes))
      throw Error('Theme resource changed during snapshot preparation')
  }
  const current = await files.read(files.name)
  if (current.version !== original.version)
    throw new ThemeFreezeConflict('Document changed during snapshot preparation', current.version)
  const changed = next !== source
  if (changed) await files.writeDocument(Buffer.from(next), original.revision)
  const saved = changed ? version(Buffer.from(next)) : original.version
  return {
    reference: snapshot.reference,
    digest: snapshot.digest,
    version: saved,
    changed,
    files: copied.length,
  }
}
