import { loadDeckResources } from '../../render/deck-resources'
/**
 * A deck made ready to draw as the app draws it (ADR-0019): its theme read and installed, its
 * diagrams drawn, its code's languages and fonts loaded. Shared by the page the command line
 * exports through and by the embedded preview (EMB-001), so both draw with one pipeline.
 */

import type { MathFont } from '../../core/lang/css/theme-settings'
import type { CsvTableResult } from '../../core/lang/semantics/charts/csv'
import { readKomaTheme, themeCssFiles } from '../../core/lang/semantics/pages/koma-theme'
import { buildDeck, type Document } from '../../core/model/deck'
import { OFFICIAL_THEMES } from '../../core/model/themes/official-themes'
import { readThemeFolder } from '../../core/model/themes/theme-folder'
import { mathRendererFor } from '../../render/math/math-renderer'
import { type AnimationPlan, prepareAnimationPlan } from '../../render/motion/animation-isolation'
import { showDeckTheme } from '../../render/styles/deck-theme'
import {
  hasKeyframesSource,
  hasScopedKeyframes,
  isAnimationFreeTheme,
  slideStyleId,
} from '../../render/styles/scoped-styles'
import { inThemeLayer } from '../../render/styles/theme-layer'
import { assertExportable, ExportValidationError } from '../validation'
import { exportPdfImages, inlinedPdfReader, type PdfExport, withPictures } from './export-pdf'

export interface ExportInput {
  /** When checking, measure automatic foregrounds against the actual themed page. */
  roleContrast?: boolean | undefined
  /** When reporting findings, include the static-output animation advisory. */
  staticOutput?: boolean | undefined
  /** When reporting findings, draw the deck and say which named fonts are missing (THM-013). */
  fonts?: boolean | undefined
  tables?: [string, CsvTableResult][] | undefined
  /** The style sheets the deck's `css:` names, by path, as read beside it (LANG-002). */
  cssFiles?: [string, string][] | undefined
  text: string
  /** The canonical .koma file's name; also titles the exported file. */
  name: string
  /** Where the deck's folder is served; its pictures are found from here. */
  base: string
  /**
   * The deck's pictures and PDF figure files, by path, as `data:` URLs, for a page whose folder is
   * not served under `base`: the desktop app hands them over (NAT-002). Only `data:` URLs are
   * taken; a picture not among them is looked for under `base`.
   */
  images?: [string, string][] | undefined
  /** Read through the CLI's bounded local resource API, never arbitrary browser fetches. */
  theme?: { text: [string, string][]; assets: [string, string][] } | undefined
}

/**
 * What stops an export from being whole: a picture that cannot be read, a theme not served; or,
 * for `koma check --layout`, text that runs out of its koma (CLI-008).
 */
export interface ExportProblem {
  page?: number
  code:
    | 'missing-picture'
    | 'theme-folder'
    | 'diagram-error'
    | 'math-error'
    | 'text-font'
    | 'font-unavailable'
    | 'font-weight-unavailable'
    | 'overflow'
    | 'column-overflow'
    | 'column-fill-unused'
    | 'text-overlap'
    | 'text-shrunk'
    | 'long-marker'
    | 'invalid-document'
    | 'table-resource'
    | 'unsupported-document'
    | 'pptx-limit'
    | 'theme-css'
  detail: string
  /** A note rather than a warning, as `column-fill-unused` is (LYT-021). */
  level?: 'note'
  /** The line the koma starts on in the file. */
  line?: number
  /**
   * For `text-shrunk`: how many pixels of the page wider, or taller, the box must be for its text
   * to fit at full size; with `both`, wider and taller together (CLI-008).
   */
  widen?: { px: number }
  taller?: { px: number }
  both?: true
}

/** Reject retired document formats before parsing, theme changes or resource loading. */
export function admissionProblem(input: ExportInput): ExportProblem | undefined {
  if (typeof input.name === 'string' && /\.koma$/i.test(input.name)) return undefined
  return {
    code: 'unsupported-document',
    detail: 'Only .koma documents can be exported; other document formats are unsupported.',
  }
}

/**
 * The deck, ready to draw as the app draws it: its diagrams drawn and its code's languages loaded,
 * which the app does as a deck opens (and a fresh page has not), and the fonts loaded.
 */
export class ThemeProblem extends Error {}

export async function deckOf(
  input: ExportInput,
  includePdf = true,
): Promise<{
  deck: Document
  animationContext: AnimationPlan | undefined
  pdf: PdfExport
  mathRenderer: import('../../render/math/math-engine').MathRenderer
  /** The theme's CSS rules left out, each where it is written (THM-005). */
  themeCss: ExportProblem[]
}> {
  const problem = admissionProblem(input)
  if (problem) throw new Error(`${problem.code}: ${problem.detail}`)
  const cssFiles = input.cssFiles ? new Map(input.cssFiles) : undefined
  const authored = input.name === 'theme.koma' ? readKomaTheme(input.text, cssFiles) : undefined
  if (authored?.problems.length) throw new ThemeProblem(authored.problems.join('\n'))
  let deck = buildDeck(input.text, undefined, {
    cssFiles,
    komaLayouts: authored?.komaLayouts,
    komaTags: authored?.komaTags,
    themeDocument: !!authored,
  })
  const invalid = deck.frontmatter.problems.filter((problem) => /theme/i.test(problem))
  if (invalid.length) throw new ThemeProblem(invalid.join('\n'))
  document.getElementById('export-folder-theme')?.remove()
  let mathFont: MathFont = authored?.mathFont ?? 'fira'
  let theme: string = deck.theme
  let animationContext: AnimationPlan | undefined
  let themeCss: ExportProblem[] = []
  if (deck.themeFolder && !input.theme)
    throw new ThemeProblem(`${deck.themeFolder}: theme folder is unavailable`)
  const themeInput = authored
    ? { text: [['theme.koma', input.text] as [string, string]], assets: input.theme?.assets ?? [] }
    : deck.themeFolder
      ? input.theme
      : {
          text: [['theme.koma', OFFICIAL_THEMES[deck.theme]] as [string, string]],
          assets: [] as [string, string][],
        }
  if (themeInput) {
    const id = deck.themeFolder
      ? `folder-${deck.themeFolder
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '-')
          .replace(/^-+|-+$/g, '')}`
      : deck.theme
    const read = readThemeFolder(id, {
      localOnly: true,
      text: new Map(themeInput.text),
      assets: new Map(themeInput.assets),
    })
    if ('error' in read) throw new ThemeProblem(`${deck.themeFolder}: ${read.error}`)
    mathFont = read.mathFont ?? 'fira'
    // A CSS rule the theme may not use is left out and the rest drawn (THM-005); it is said with
    // the deck's problems, so an export is still refused while it is there.
    const leftOut = read.leftOut?.map((issue) => issue.problem) ?? []
    themeCss = leftOut.map((detail) => ({ code: 'theme-css', detail }))
    if (read.problems.some((problem) => !leftOut.includes(problem)))
      throw new ThemeProblem(`${deck.themeFolder}: ${read.problems.join('\n')}`)
    deck = buildDeck(input.text, undefined, {
      cssFiles,
      komaLayouts: read.komaLayouts,
      komaTags: read.komaTags,
      themeDocument: !!authored,
      animationFreeTheme: isAnimationFreeTheme(read.css) ? deck.themeFolder : undefined,
    })
    deck = { ...deck, themeTitle: read.name }
    // The theme document's shared CSS was already checked and installed as theme CSS.
    // Do not apply it a second time as restricted document CSS to each sample page.
    if (authored)
      deck = {
        ...deck,
        slides: deck.slides.map((slide) =>
          slide.css ? { ...slide, css: { ...slide.css, document: '' } } : slide,
        ),
      }
    const source = new Map(themeInput.text).get('theme.koma')
    if (
      source &&
      (hasKeyframesSource(readKomaTheme(source, themeCssFiles(new Map(themeInput.text))).css) ||
        deck.slides.some(hasScopedKeyframes))
    ) {
      const prepared = prepareAnimationPlan(
        {
          text: readKomaTheme(source, themeCssFiles(new Map(themeInput.text))).css,
          scope: id,
          assets: new Map(themeInput.assets),
          localOnly: true,
        },
        deck.slides.map((slide) => ({ slide, scope: slideStyleId(slide) ?? 'no-local-css' })),
      )
      if (prepared.problems.length) throw new ExportValidationError(prepared.problems)
      animationContext = prepared.plan
    }
    const style = document.createElement('style')
    style.id = 'export-folder-theme'
    style.textContent = inThemeLayer(animationContext?.themeBase ?? read.css)
    document.head.append(style)
    theme = id
  }
  assertExportable(deck, animationContext, { base: input.base })
  showDeckTheme(theme)
  await loadDeckResources(deck)
  await document.fonts.ready
  const pictures = input.images
    ? new Map(input.images.filter(([, url]) => url.startsWith('data:')))
    : undefined
  const pdf = withPictures(
    includePdf
      ? await exportPdfImages(deck, input.base, pictures && inlinedPdfReader(pictures))
      : { images: undefined, problems: [] },
    pictures,
  )
  return { deck, animationContext, pdf, mathRenderer: mathRendererFor(mathFont), themeCss }
}
