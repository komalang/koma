/** Source and owned resources, independent of their temporary display URLs. */
import type { TextFormat } from './text-format'

/**
 * How a kept source is written. Documents are Koma text; `markdown` names only drafts kept by
 * older versions, which are offered for recovery and never opened for editing (ADR-0016).
 */
export type Syntax = 'koma'

export interface DocumentAsset {
  path: string
  bytes: Uint8Array
  mediaType: string
}

export interface DocumentSnapshot {
  /** The editor's LF text without a BOM. */
  text: string
  syntax: Syntax
  format?: TextFormat | undefined
  assets?: readonly DocumentAsset[] | undefined
  /** Owned theme bytes kept with an unsaved draft, including its theme.koma. */
  themeFiles?: readonly { readonly path: string; readonly bytes: Uint8Array }[] | undefined
  /** TextPack metadata retained with a package draft, including other applications' fields. */
  komadocInfo?: Readonly<Record<string, unknown>> | undefined
  /** Recovery text remains available when stored resources cannot be used safely. */
  assetProblem?: 'invalid-assets' | undefined
  /** The package file a draft came from, and the exact bytes it was read or saved as. */
  packageOrigin?: PackageOrigin | undefined
  /**
   * The `.koma` file a draft holds unsaved edits of, and the exact bytes it held when they began:
   * a draft restored after a crash saves back to it only while it still holds them (SRC-010).
   */
  fileOrigin?: PackageOrigin | undefined
  /**
   * The GitHub address (`owner/repo/branch/path.koma`) of the deck a draft is a copy of, so the
   * copy can open again from that deck with its pictures (SRC-006, GH-004).
   */
  github?: string | undefined
  /**
   * Whether the draft's text is the deck as this device keeps it, with no unsaved edits: such a
   * copy is not carried over a newer version of the deck when it opens (SRC-006, GH-004, GH-009).
   */
  githubSaved?: boolean | undefined
  /**
   * The commit of the GitHub deck this draft's edits were made from (GH-013). Absent when not
   * known: a draft kept before it was recorded.
   */
  githubBase?: string | undefined
}

/** A restored package or file draft may save back only while the file still has these bytes. */
export interface PackageOrigin {
  readonly handle: FileSystemFileHandle
  readonly size: number
  readonly sha256: string
}

/** A trusted template manifest; URLs are not discovered by scanning its source. */
export interface TemplateSource {
  sourceUrl: string
  assets?: readonly { path: string; url: string }[]
}
