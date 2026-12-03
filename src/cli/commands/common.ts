/**
 * What every `koma` command shares (CLI-001): the `Env` it reads and writes through, the
 * `Failure` that says why it stopped and with which exit code, and reading, writing and the
 * standard form of a source.
 */
import { createHash } from 'node:crypto'
import { applyChanges, formatKoma } from '../../core/lang/format'
import { withPageGridMigration } from '../../core/lang/format/page-grid-migration'
import type { DocumentByteFile } from '../../io/public/document-files'
import { readText } from '../../io/public/text-format'
import type { ExportJob, ExportResult } from '../browser'
import type { CliWriteResult } from '../disk-write'
import { decodeSource } from '../source-bytes'
import type { CopiedTheme } from '../theme-copy'
import type { FrozenTheme } from '../theme-snapshot'

type CliWrite = (path: string, bytes: Uint8Array, options?: { flag: 'wx' | 'w' }) => void

export interface Env {
  read(path: string): Uint8Array
  exists(path: string): boolean
  /** Checks whether an existing output aliases its input. */
  sameFile?: (a: string, b: string) => boolean
  /** Publishes a whole file. wx atomically refuses any existing entry, including late creators. */
  write: CliWrite | ((...args: Parameters<CliWrite>) => CliWriteResult | undefined)
  stdout(text: string): void
  stderr(text: string): void
  /** Standard input stream for interactive stdio commands such as `koma mcp` (MCP-001). */
  stdin?: AsyncIterable<string | Uint8Array>
  /** Pins an explicitly named regular file for safe read-only reads without crossing links (MCP-011). */
  pinReadOnlyFile?: (path: string) => () => Uint8Array
  /** Makes a folder and those above it, if they are not there. */
  makeFolder(path: string): void
  /**
   * Reads the style sheets a deck's `css:` names, admitted as pictures are (LANG-002); nothing when
   * it names none. Absent where files are not read.
   */
  readStyles?: (file: string, text: string) => Promise<ReadonlyMap<string, string> | undefined>
  /** Draws the deck in a browser and exports it (CLI-007); absent where no browser is. */
  exportDeck?: (job: ExportJob) => Promise<ExportResult>
  /** Collect a complete local sharing package without rendering it. */
  packageDeck?: (
    file: string,
    text: string,
    version: string,
    /** The cover to write with it (KDOC-013). */
    preview?: Uint8Array,
  ) => Promise<Uint8Array>
  /** Creates a validated editable theme copy without changing a document. */
  copyTheme?: (source: string, destination: string) => Promise<CopiedTheme>
  freezeTheme?: (file: string, expectedVersion?: string) => Promise<FrozenTheme>
}

/** Why a command did not succeed, for `--json` (CLI-001). */
type Reason =
  | 'usage'
  | 'io'
  | 'exists'
  | 'internal'
  | 'digest-mismatch'
  | 'no-target'
  | 'ambiguous-target'
  | 'not-in-brackets'
  | 'incomplete'
  | 'no-browser'
  | 'no-theme'

export class Failure extends Error {
  constructor(
    readonly reason: Reason,
    message: string,
    /** More to say in `--json`, such as the file's version. */
    readonly more: Record<string, unknown> = {},
  ) {
    super(message)
  }
}

/** Reasons that are a condition not met (1), not a failure to run (2) (CLI-001). */
const CONDITION: ReadonlySet<Reason> = new Set([
  'digest-mismatch',
  'no-target',
  'ambiguous-target',
  'not-in-brackets',
  'incomplete',
])

/** The exit code a failure ends with (CLI-001). */
export const exitCode = (failure: Failure) => (CONDITION.has(failure.reason) ? 1 : 2)

export const encoder = new TextEncoder()
export const versionOf = (bytes: Uint8Array) => createHash('sha256').update(bytes).digest('hex')

/** File system errors that mean a file could not be read or written (CLI-001: 2, not 1). */
const IO_CODES = new Set([
  'ENOENT',
  'EACCES',
  'EPERM',
  'EISDIR',
  'ENOTDIR',
  'EROFS',
  'ENOSPC',
  'EMFILE',
])

/** A host step's error: a read or write that failed is 2 (`io`); anything else did not complete (1). */
export function hostFailure(command: string, error: unknown): Failure {
  const message = error instanceof Error ? error.message : String(error)
  if (IO_CODES.has((error as NodeJS.ErrnoException)?.code ?? ''))
    return new Failure('io', `koma ${command}: ${message}`)
  return new Failure('incomplete', message)
}

export function readBytes(env: Env, file: string): Uint8Array {
  try {
    return env.read(file)
  } catch (error) {
    throw new Failure('io', `koma: cannot read ${file}: ${(error as Error).message}`)
  }
}

export function load(env: Env, file: string) {
  const bytes = readBytes(env, file)
  let source: string
  try {
    source = decodeSource(bytes)
  } catch {
    throw new Failure('io', `koma: ${file} is not a valid UTF-8 Koma text source`)
  }
  return { bytes, version: versionOf(bytes), rawSource: source, ...readText(source) }
}

export function saveBytes(env: Env, file: string, bytes: Uint8Array, createOnly = false) {
  let result: ReturnType<Env['write']>
  try {
    result = env.write(file, bytes, { flag: createOnly ? 'wx' : 'w' })
  } catch (error) {
    if (createOnly && (error as NodeJS.ErrnoException).code === 'EEXIST')
      throw new Failure('exists', `koma: ${file} is there already`)
    throw new Failure('io', `koma: cannot write ${file}: ${(error as Error).message}`)
  }
  reportCleanupWarning(env, file, result)
}

export function reportCleanupWarning(env: Env, file: string, result: ReturnType<Env['write']>) {
  if (!result?.cleanupWarning) return
  const { temporaryPath, message } = result.cleanupWarning
  env.stderr(
    `${file}: warning: output-cleanup: output already written; temporary cleanup could not be completed or verified at ${temporaryPath}: ${message}. Do not repeat the write to clean up the temporary file.\n`,
  )
}

export function save(env: Env, file: string, text: string, createOnly = false) {
  saveBytes(env, file, encoder.encode(text), createOnly)
}

/** A .komadoc opened: its source as read, and the files it carries. */
export interface PackageSource {
  version: string
  format: import('../../io/public/text-format').TextFormat
  rawSource: string
  text: string
  assets: readonly DocumentByteFile[]
  /** The package's valid cover, kept when it is packed again (KDOC-013). */
  preview?: Uint8Array | undefined
}

/** A source as read, with what writing it back needs. */
export interface Loaded {
  version: string
  text: string
  format: ReturnType<typeof readText>['format']
  bytes: Uint8Array
  rawSource: string
}

/** The standard form of a text (LANG-019), and the ranges it left as written. */
export function standardForm(text: string, visualMigrations = false) {
  // `koma format --write` writes a grid on `page` for the page body (THM-023).
  const done = withPageGridMigration(text, undefined, visualMigrations, formatKoma)
  // The changes are in document order, and an insertion can share its offset with the
  // replacement after it: apply them as the formatter orders them, last first.
  const out = applyChanges(text, done.changes)
  return { out, changed: done.changes.length > 0, skipped: done.skipped, held: done.held }
}

/**
 * Where a text first leaves the standard form, and why, as `koma check` says it (LANG-019): the
 * line of the first change, then each kind of change in the order met. Attributes put in their
 * order (FMT-009) keep every character; spacing, indentation and line breaks change only
 * whitespace; anything else is another rule of the form.
 */
export function standardFormCause(text: string): string | undefined {
  const { changes } = formatKoma(text)
  const first = changes[0]
  if (!first) return undefined
  const kinds: string[] = []
  for (const change of changes) {
    const before = text.slice(change.from, change.to)
    const strip = (value: string) => value.replace(/\s+/g, '')
    const sorted = (value: string) => [...strip(value)].sort().join('')
    const kind =
      strip(before) === strip(change.insert)
        ? 'spacing, indentation or line breaks'
        : sorted(before) === sorted(change.insert)
          ? 'attribute order (FMT-009)'
          : 'other rules of the form (LANG-019)'
    if (!kinds.includes(kind)) kinds.push(kind)
  }
  const line = text.slice(0, first.from).split(/\r\n|\r|\n/).length
  return `from line ${line}: ${kinds.join(', ')}`
}

/**
 * Writes a new text over a source read at its version: a .komadoc keeps its package around the
 * new source. Rechecked just before writing; this narrows the race but is not a filesystem lock.
 */
export async function writeBack(
  env: Env,
  verb: string,
  file: string,
  read: Loaded,
  written: string,
  inPackage: boolean,
): Promise<Uint8Array> {
  const bytes = inPackage
    ? await (await import('../../io/public/komadoc-archive')).replaceKomaDocSource(
        read.bytes,
        written,
      )
    : encoder.encode(written)
  const current = versionOf(readBytes(env, file))
  if (current !== read.version)
    throw new Failure('digest-mismatch', `koma ${verb}: ${file} changed while it was read`, {
      digest: current,
    })
  saveBytes(env, file, bytes)
  return bytes
}
