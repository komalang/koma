/**
 * What an importer is (IO-010): its name, the files it claims, a cheap test of the bytes, and a
 * reader into the shared `ImportedDeck`. `detect` runs on every file offered to Open, so it reads
 * only the probe; the reader's own code may load when it is chosen.
 */
import type { ImportedDeck } from './ir'
import { zipEntryNames } from './zip'

export interface ImportInput {
  /** The file's name, for its extension; never opened again. */
  readonly name: string
  /** The file's bytes. Importers only read them (IO-011). */
  readonly bytes: Uint8Array
}

export interface ImportOptions {
  /** The variant to read the file as (`gfm`), when its importer has several and the file is not to say. */
  readonly from?: string
}

/** What `detect` may look at, each part computed once and only when asked. */
export interface ImportProbe {
  readonly name: string
  /** The lower-case extension with its dot, or '' without one. */
  readonly extension: string
  readonly bytes: Uint8Array
  /** Whether the bytes begin with `magic`. */
  startsWith(magic: readonly number[]): boolean
  /** The bytes as UTF-8 text with any BOM kept, or undefined for an archive or binary data. */
  text(): string | undefined
  /** The YAML between a leading pair of `---` lines in text, or undefined. */
  frontmatter(): string | undefined
  /** The names a ZIP archive lists, or undefined when the bytes are not one. */
  zipEntries(): readonly string[] | undefined
}

export interface KomaImporter {
  /** Stable, lower-case: what `koma import` reports and Open names the kind of file. */
  readonly id: string
  /** The format's name for people. */
  readonly label: string
  /** Lower-case extensions with their dot, in the order a picker lists them. */
  readonly extensions: readonly string[]
  readonly mediaTypes?: readonly string[]
  /** The variants `from` may name; the first is not a default, the file decides. */
  readonly variants?: readonly string[]
  /**
   * Tried before lower numbers when several claim a file: a format written inside another (Marp
   * in Markdown) goes above the one it is written in. 0 when left out.
   */
  readonly priority?: number
  detect(probe: ImportProbe): boolean
  read(input: ImportInput, options?: ImportOptions): Promise<ImportedDeck>
}

/**
 * An importer described up front and loaded only when a file it detects is read (tier 2): an
 * optional reader that neither the first page nor `koma` pays for until it is used.
 */
export interface LazyImporter extends Omit<KomaImporter, 'read'> {
  load(): Promise<KomaImporter>
}

export type ImporterEntry = KomaImporter | LazyImporter

export const isLazy = (entry: ImporterEntry): entry is LazyImporter => 'load' in entry

export function extensionOf(name: string): string {
  const base = name.slice(name.lastIndexOf('/') + 1)
  const dot = base.lastIndexOf('.')
  return dot > 0 ? base.slice(dot).toLowerCase() : ''
}

/** UTF-8 text as Koma sources decode it: strict, with a BOM kept (FMT-001). */
export function decodeText(bytes: Uint8Array): string | undefined {
  try {
    return new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes)
  } catch {
    return undefined
  }
}

export function probe(input: ImportInput): ImportProbe {
  const { name, bytes } = input
  let text: string | undefined | null = null
  let entries: readonly string[] | undefined | null = null
  const self: ImportProbe = {
    name,
    extension: extensionOf(name),
    bytes,
    startsWith: (magic) => magic.every((byte, at) => bytes[at] === byte),
    text() {
      if (text === null)
        text = self.zipEntries() !== undefined || bytes.includes(0) ? undefined : decodeText(bytes)
      return text
    },
    frontmatter() {
      const match = /^﻿?---[ \t]*\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)/.exec(self.text() ?? '')
      return match?.[1]
    },
    zipEntries() {
      if (entries === null) entries = zipEntryNames(bytes)
      return entries
    },
  }
  return self
}
