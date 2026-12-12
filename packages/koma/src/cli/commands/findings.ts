/**
 * What `lint`, `check` and `export` find in a deck, and how they say it (CLI-001, CLI-003,
 * CLI-008): as a line people read, or with its advice in `--json`.
 */
import { basename, dirname, isAbsolute, join, posix, relative } from 'node:path'
import type { Finding, FindingHint } from '../../core/lang/core'
import { cssFilesOf, deckCssFiles, deckCssText, readDeckCss } from '../../core/lang/css/deck-css'
import { legacyPageGridFindings } from '../../core/lang/css/legacy-page-grid'
import { unmatchedPartSelectors } from '../../core/lang/css/part-selectors'
import { themeDeclarationLines } from '../../core/lang/css/theme-yaml'
import { unknownTextClasses } from '../../core/lang/format/text-classes'
import { scanLines } from '../../core/lang/parser/lines'
import { findingAdvice } from '../../core/lang/semantics/finding-advice'
import { readKomaTheme } from '../../core/lang/semantics/pages/koma-theme'
import { readText as readKoma } from '../../core/lang/text'
import { largePictures, megabytes } from '../../core/model/resources/large-picture'
import { shippedThemeSource } from '../../core/model/themes/official-themes'
import { DEFAULT_THEME } from '../../core/model/themes/theme'
import { themeCssIssues, themeCssPlace } from '../../core/model/themes/theme-css-issues'
import { deckCssFileMap, decodeCssFile } from '../../io/public/deck-css-files'
import { MAX_DOCUMENT_BYTES } from '../../io/public/document-assets'
import { readText } from '../../io/public/text-format'
import { decodeSource } from '../source-bytes'
import type { Env, PackageSource } from './common'

/** What the drawing finds (CLI-008): a finding on a page, the koma named in its detail. */
export interface LayoutFinding {
  /** A note for `column-fill-unused` (LYT-021); a warning otherwise. */
  level: 'warning' | 'note'
  code: string
  page?: number
  line?: number
  detail: string
  /** For `text-shrunk`: the room its text needs at full size, in page pixels (CLI-008). */
  widen?: { px: number }
  taller?: { px: number }
  both?: true
}

export interface PackageFinding {
  level: 'note'
  code: 'package-resources-unchecked' | 'large-picture'
  line?: number | undefined
  detail: string
}

/** A CSS rule the theme leaves out, at its place in the theme (THM-005, CLI-003). */
export interface ThemeCssFinding {
  level: 'warning'
  code: 'theme-css'
  line?: number
  detail: string
}

/** A source not in the standard form, as `koma check` says it (CLI-010). */
export interface FormatFinding {
  level: 'warning'
  code: 'not-formatted'
  line?: undefined
  detail: string
}

/** The large pictures the deck shows (AST-013), read from its package or beside it. */
export function largePictureFindings(
  env: Env,
  file: string,
  text: string,
  packageSource?: PackageSource,
): PackageFinding[] {
  const folder = dirname(file)
  const read = (path: string): Uint8Array | undefined => {
    if (packageSource) {
      const asset = packageSource.assets.find((item) => item.path === path)
      return asset ? new Uint8Array(asset.bytes) : undefined
    }
    const full = join(folder, path)
    const inside = relative(folder, full)
    if (inside.startsWith('..') || isAbsolute(inside) || !env.exists(full)) return undefined
    try {
      return env.read(full)
    } catch {
      return undefined
    }
  }
  return largePictures(text, read).map((picture) => ({
    level: 'note',
    code: 'large-picture',
    line: picture.line,
    detail: `${picture.path} ${picture.width}x${picture.height}, ${megabytes(picture.bytes)} MB`,
  }))
}

/** What a hint says, after a finding (LANG-003, LANG-020). */
const HINT_WORDS: Record<FindingHint, string> = {
  'deck-settings': 'deck settings go in ===',
  'quote-colon': 'quote a value that holds ":"',
  'page-break': 'page breaks are +++',
}

/** How to fix a finding (CLI-001): the advice, when its words do not already say it. */
function adviceOf(f: {
  code: string
  detail?: string | undefined
  fix?: unknown
  safe?: boolean | undefined
  hints?: unknown
}) {
  return findingAdvice({
    code: f.code,
    detail: f.detail,
    fix: f.fix,
    // A fix that keeps the meaning, whatever its code's usually do, is check --write's (CLI-010).
    safe: f.safe,
    hints: Array.isArray(f.hints) ? f.hints : undefined,
  })
}

/** Findings as JSON says them: each with its advice, when there is one. */
export function advised<F extends { code: string; detail?: string | undefined }>(
  findings: readonly F[],
): (F & { advice?: string })[] {
  return findings.map((f) => {
    const advice = adviceOf(f)
    return advice ? { ...f, advice } : f
  })
}

/** A refusing export problem's advice, as said after it on stderr. */
export function problemAdvice(p: { code: string; detail: string }) {
  const advice = findingAdvice(p)
  return advice ? ` (${advice})` : ''
}

/** A finding as people read it: `file:line: level: code [page n] detail (hints; advice)`. */
export const said = (
  file: string,
  f: Finding | LayoutFinding | PackageFinding | FormatFinding | ThemeCssFinding,
) => {
  const words = [
    ...('hints' in f && f.hints ? f.hints.map((h) => HINT_WORDS[h]) : []),
    ...[adviceOf(f) ?? []].flat(),
  ]
  const hints = words.length ? ` (${words.join('; ')})` : ''
  return `${file}${f.line ? `:${f.line}` : ''}: ${f.level}: ${f.code}${'page' in f && f.page ? ` page ${f.page}` : ''}${f.detail ? ` ${f.detail}` : ''}${hints}\n`
}

/** The style sheets the deck's `css:` names, from its package or its folder (LANG-002). */
export async function styleSheets(
  env: Env,
  file: string,
  text: string,
  packageSource?: PackageSource,
): Promise<ReadonlyMap<string, string> | undefined> {
  if (!packageSource) return env.readStyles?.(file, text)
  return deckCssFileMap(text, (path) => {
    const asset = packageSource.assets.find((item) => item.path === path)
    return asset ? decodeCssFile(new Uint8Array(asset.bytes)) : undefined
  })
}

/**
 * The Koma theme document a deck names by path, read beside the deck without a browser (CLI-001,
 * CLI-003): `theme.koma` itself, or the `theme.koma` in the named folder. `unreadable` names the
 * path when the reference is a file that cannot be read inside the deck's folder; nothing when the
 * deck names a shipped theme or a folder without a `theme.koma`.
 */
type DeckTheme = { source: string; path: string } | { unreadable: string } | undefined

export function readDeckTheme(
  env: Env,
  file: string,
  text: string,
  packageSource?: PackageSource,
): DeckTheme {
  const reference = readKoma(text).settings.theme
  if (reference === undefined || !/[/\\]/.test(reference)) return undefined
  const fileTheme = /\.koma$/i.test(reference)
  const path = fileTheme ? reference : `${reference.replace(/[/\\]+$/, '')}/theme.koma`
  const folder = dirname(file)
  const full = join(folder, path)
  const inside = relative(folder, full)
  if (isAbsolute(path) || inside.startsWith('..') || isAbsolute(inside))
    return { unreadable: reference }
  if (fileTheme && basename(path) !== 'theme.koma') return { unreadable: reference }
  const packageAsset = packageSource?.assets.find(
    (asset) => asset.path === inside.replaceAll('\\', '/'),
  )
  if (!fileTheme && (packageSource ? !packageAsset : !env.exists(full))) return undefined
  try {
    if (packageSource && !packageAsset) return { unreadable: reference }
    const bytes = packageAsset ? new Uint8Array(packageAsset.bytes) : env.read(full)
    if (bytes.length > MAX_DOCUMENT_BYTES) return { unreadable: reference }
    return { source: decodeSource(bytes), path: inside.replaceAll('\\', '/') }
  } catch {
    return { unreadable: reference }
  }
}

/** A text file beside the deck, by its path from the deck's folder, from its package or its disk. */
function cssBeside(env: Env, file: string, packageSource?: PackageSource) {
  const folder = dirname(file)
  return (path: string): string | undefined => {
    const full = join(folder, path)
    const inside = relative(folder, full)
    if (isAbsolute(path) || inside.startsWith('..') || isAbsolute(inside)) return undefined
    try {
      if (packageSource) {
        const asset = packageSource.assets.find(
          (item) => item.path === inside.replaceAll('\\', '/'),
        )
        return asset ? decodeCssFile(new Uint8Array(asset.bytes)) : undefined
      }
      return env.exists(full) ? decodeCssFile(env.read(full)) : undefined
    } catch {
      return undefined
    }
  }
}

/**
 * The rules the theme's CSS leaves out (THM-005), read without a browser as the app reads them: in
 * a theme document at the rule's line, or at the `css:` line for a style sheet it names; in a deck
 * at its `theme:` line, the theme's file and line said in the detail.
 */
export function themeCssFindings(
  env: Env,
  file: string,
  text: string,
  packageSource?: PackageSource,
  deckTheme?: DeckTheme,
): ThemeCssFinding[] {
  const own = basename(file) === 'theme.koma'
  if (!own && !(deckTheme && 'source' in deckTheme)) return []
  const theme =
    deckTheme && 'source' in deckTheme && !own
      ? { source: readText(deckTheme.source).text, path: deckTheme.path }
      : { source: text, path: 'theme.koma' }
  const { source } = theme
  const folder = posix.dirname(theme.path)
  const read = cssBeside(env, file, packageSource)
  const files = new Map<string, string>()
  for (const path of deckCssFiles(source)) {
    const css = read(posix.join(folder, path))
    if (css !== undefined) files.set(path, css)
  }
  const issues = themeCssIssues(source, files)
  if (own)
    return issues.map((issue) => ({
      level: 'warning',
      code: 'theme-css',
      ...(issue.documentLine === undefined ? {} : { line: issue.documentLine }),
      detail:
        issue.file === 'theme.koma' ? issue.detail : `${themeCssPlace(issue)}: ${issue.detail}`,
    }))
  const setting = scanLines(text).lines.find(
    (line) => line.kind === 'setting' && line.key === 'theme',
  )
  return issues.map((issue) => ({
    level: 'warning',
    code: 'theme-css',
    ...(setting === undefined ? {} : { line: setting.index + 1 }),
    detail: `${posix.join(folder, themeCssPlace(issue))}: ${issue.detail}`,
  }))
}

/**
 * A note when the deck's theme folder, or the theme document's own folder, holds a `layouts/`
 * folder: Koma does not read it (THM-002). Found on disk or among a package's files.
 */
export function unreadThemeLayouts(
  env: Env,
  file: string,
  text: string,
  packageSource?: PackageSource,
): Finding[] {
  const reference = readKoma(text).settings.theme
  const own = basename(file) === 'theme.koma'
  if (!own && (reference === undefined || !/[/\\]/.test(reference))) return []
  const named = reference?.replaceAll('\\', '/').replace(/\/+$/, '') ?? ''
  // A theme document is named theme.koma; another file is not read as a theme (CLI-003).
  if (!own && /\.koma$/i.test(named) && basename(named) !== 'theme.koma') return []
  let theme = ''
  if (!own) theme = /\.koma$/i.test(named) ? dirname(named) : named
  if (isAbsolute(theme)) return []
  const path = join(theme, 'layouts').replaceAll('\\', '/')
  if (path.startsWith('../')) return []
  const found = packageSource
    ? packageSource.assets.some((asset) => asset.path.startsWith(`${path}/`))
    : env.exists(join(dirname(file), path))
  return found ? [{ level: 'note', code: 'theme-layouts-unused', detail: path }] : []
}

/**
 * The theme a source is read against (CLI-003, CLI-018): a theme document itself, the local theme
 * it names, or the built-in theme it names, as the app reads them.
 */
export function themeOf(file: string, text: string, deckTheme?: DeckTheme) {
  const themeDocument = basename(file) === 'theme.koma' ? readKomaTheme(text) : undefined
  const themeName = readKoma(text).settings.theme ?? DEFAULT_THEME
  const shipped = shippedThemeSource(themeName)
  const official = shipped === undefined ? undefined : readKomaTheme(shipped)
  const local =
    deckTheme && 'source' in deckTheme ? readKomaTheme(readText(deckTheme.source).text) : undefined
  return { themeDocument, local, selectedTheme: themeDocument ?? local ?? official }
}

/** What the linter finds in a source (CLI-003), the theme it names read as the app reads it. */
export function lintFindings(
  file: string,
  text: string,
  layoutChecked: boolean,
  packageSource?: PackageSource,
  cssFiles?: ReadonlyMap<string, string>,
  deckTheme?: DeckTheme,
): (Finding | LayoutFinding | PackageFinding)[] {
  const { themeDocument, local, selectedTheme } = themeOf(file, text, deckTheme)
  const parsed = readKoma(text, selectedTheme?.komaLayouts, selectedTheme?.komaTags)
  const declared = themeDocument ? themeDeclarationLines(scanLines(text).lines) : undefined
  let findings: (Finding | LayoutFinding | PackageFinding)[] = [
    ...parsed.findings.filter(
      (finding) =>
        !(
          declared?.has(finding.line ?? -1) &&
          (finding.code === 'unknown-setting' || finding.code === 'bad-setting-line')
        ),
    ),
    ...(themeDocument?.problems ?? []).map((detail) => ({
      level: 'warning' as const,
      code: 'theme-document',
      detail,
    })),
  ]
  // A class on text that neither the theme's CSS nor the deck's draws (LANG-011), when both
  // are read here: a deck naming CSS files this run did not read is not checked.
  const deckCss = readDeckCss(text)
  const files = deckCss.pieces.filter((piece) => piece.kind === 'file')
  if (selectedTheme && (files.length === 0 || cssFiles)) {
    const sheets = [themeDocument ? '' : selectedTheme.css, deckCssText(deckCss, cssFiles).css]
    findings.push(...unknownTextClasses(parsed.tree, text, sheets))
  }
  findings.push(...unmatchedPartSelectors(text, cssFilesOf(deckCss), cssFiles))
  // A grid a CSS file writes on `page` is left out; the reader says the deck's own (THM-023).
  findings.push(...legacyPageGridFindings(text, cssFilesOf(deckCss), cssFiles))
  // A style sheet `css:` names that cannot be read beside the deck (LANG-002).
  if (cssFiles) {
    const css = deckCss
    for (const piece of css.pieces)
      if (piece.kind === 'file' && !cssFiles.has(piece.path))
        findings.push({
          level: 'error',
          code: 'css-file-unavailable',
          ...(css.line === undefined ? {} : { line: css.line }),
          detail: piece.path,
        })
  }
  if (!layoutChecked && !local && /[/\\]/.test(parsed.settings.theme ?? '')) {
    // A source-only check has not loaded the theme, so a fallback layout is not proof that a
    // theme-defined layout or slot is unknown. Keep the warning and say how to verify it.
    findings = findings.map((finding) =>
      finding.code === 'unknown-tag' ||
      finding.code === 'unknown-layout' ||
      finding.code === 'slot-not-in-layout'
        ? {
            level: 'warning',
            code: finding.code === 'unknown-tag' ? 'theme-tag-unchecked' : 'theme-layout-unchecked',
            ...(finding.line === undefined ? {} : { line: finding.line }),
            detail: packageSource
              ? `${finding.detail ?? ''}: package themes are not yet resolved by the CLI`
              : deckTheme && 'unreadable' in deckTheme
                ? `${finding.detail ?? ''}: the theme ${deckTheme.unreadable} cannot be read`
                : `${finding.detail ?? ''}: run check --layout to resolve the theme`,
          }
        : finding,
    )
  }
  if (packageSource && !layoutChecked)
    findings.push({
      level: 'note',
      code: 'package-resources-unchecked',
      detail: 'Package resource references and rendered layout were not checked',
    })
  return findings
}
