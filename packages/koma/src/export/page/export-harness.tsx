import { registerMigrations } from '../../core/lang/format/migration-notes'
import { roleContrastIn } from '../../render/styles/role-colours'
import {
  missingFontDetail,
  missingFontsIn,
  requireTextFonts,
  unavailableWeightDetail,
  unavailableWeightsIn,
} from '../../render/text/text-fonts'
import { missingAlt } from '../missing-alt'
import { scanDeckCssMotion } from '../motion-advisories'
import { omittedCharts } from '../omitted-charts'
import { plainFormulas } from '../plain-formulas'
import { sayEnglish } from '../pptx/english-cautions'
import { type ExportNotes, pptxCautions } from '../pptx/pptx-cautions'
import { flowColumnItems, unheldEnds } from '../unheld-ends'
import { ExportValidationError } from '../validation'
/**
 * The page the command line exports through (ADR-0019, CLI-006, CLI-007): the app's own export
 * functions, called with a deck's text and no editor around them. The command line opens it in
 * headless Chromium, serves the deck's folder under `base`, and calls `window.komaExport`. Only
 * the slides' styles load here, so the HTML file carries no styles of the app's own screens.
 */
import '../../render/slide-layer.css'
import { render } from 'solid-js/web'
import type { Finding } from '../../core/lang/core'
import { readKomaTheme, themeCssFiles } from '../../core/lang/semantics/pages/koma-theme'
import { type Document, deckTitle, shownDeck } from '../../core/model/deck'
import { documentType } from '../../core/model/page'
import type { PdfLayout } from '../../core/model/resources/pdf-layout'
import { tableProblems } from '../../core/model/resources/table-validation'
import { collectThemePackage } from '../../core/model/themes/theme-package'
import { columnFindings, fitSlots, overflows } from '../../render/fit'
import { longMarker, markerRoom } from '../../render/long-marker'
import { cancelMath, requireMath, typesetMath } from '../../render/math/math-dom'
import type { AnimationPlan } from '../../render/motion/animation-isolation'
import { renderSlide } from '../../render/slide'
import { hasKeyframesSource, hasScopedKeyframes } from '../../render/styles/scoped-styles'
import { requirePhraseBreaks } from '../../render/text/auto-phrase-fallback'
import { generatedTextCollisions } from '../../render/text/text-collisions'
import { horizontalTextOverflow } from '../../render/text/text-overflow'
import { exportTitle } from '../files'
import { buildHtml } from '../html'
import { measureSlides } from '../measure'
import { PrintDeck } from '../PrintDeck'
import { buildPptx } from '../pptx/pptx'
import { isPptxLimit } from '../pptx/pptx-limit'
import { fittedTextIn, fullSizeAdvice, fullSizeRoom } from '../text-fit-diagnostics'
import type { PdfExport } from './export-pdf'
import {
  admissionProblem,
  deckOf,
  type ExportInput,
  type ExportProblem,
  ThemeProblem,
} from './prepare-deck'

// The export page says the notes on old forms at once, for koma check --layout (LANG-040).
registerMigrations()

export type { ExportInput, ExportProblem } from './prepare-deck'

/**
 * The deck made ready once for the calls one export makes in turn (problems, findings, then the
 * file), which all pass the same deck: it is read, its theme installed and its PDF pictures
 * converted once instead of for each. A call with other input makes it ready again.
 */
let ready: { key: string; pdf: boolean; prepared: ReturnType<typeof deckOf> } | undefined
function preparedDeck(input: ExportInput, includePdf = true): ReturnType<typeof deckOf> {
  // What only steers the findings does not change the deck.
  const { staticOutput: _static, fonts: _fonts, ...deckInput } = input
  const key = JSON.stringify(deckInput)
  if (ready && ready.key === key && (ready.pdf || !includePdf)) {
    // As making it ready again would: its theme's styles last in the head, in the same order.
    const style = document.getElementById('export-folder-theme')
    if (style) document.head.append(style)
    return ready.prepared
  }
  const prepared = deckOf(input, includePdf)
  const entry = { key, pdf: includePdf, prepared }
  ready = entry
  // A deck that could not be made ready is tried again by the next call.
  prepared.catch(() => {
    if (ready === entry) ready = undefined
  })
  return prepared
}

function requirePdfReady(pdf: PdfExport) {
  const first = pdf.problems[0]
  if (first) throw new Error(first.detail)
  return pdf.images
}

function requireTablesReady(deck: Document, input: ExportInput) {
  const tables = new Map(input.tables ?? [])
  const errors = tableProblems(deck.slides, tables).filter((problem) => problem.level === 'error')
  if (errors.length) throw new ExportValidationError(errors.map((problem) => problem.message))
  return tables
}

/** The PowerPoint file, as base64 (EXP-002). */
async function pptx(input: ExportInput): Promise<string> {
  return (await drawnPptx(input)).file
}

/** The PowerPoint file, as base64, and the line ends it does not hold to their box (INS-014). */
async function drawnPptx(input: ExportInput): Promise<{ file: string } & Required<ExportNotes>> {
  const prepared = await preparedDeck(input)
  const deck = shownDeck(prepared.deck)
  const images = requirePdfReady(prepared.pdf)
  const measured = await measureSlides(deck, {
    mathRenderer: prepared.mathRenderer,
    base: input.base,
    images,
    tables: requireTablesReady(deck, input),
    animationContext: prepared.animationContext,
  })
  const file = await base64(
    await buildPptx(
      measured,
      deck.page,
      exportTitle(deckTitle(prepared.deck), input.name),
      prepared.mathRenderer,
    ),
  )
  return {
    file,
    unheld: unheldEnds(measured),
    plain: plainFormulas(measured),
    charts: omittedCharts(measured),
    alt: missingAlt(deck.slides),
    columns: flowColumnItems(measured),
  }
}

function roleContrastFindings(deck: Document, input: ExportInput): Finding[] {
  const host = document.createElement('div')
  host.style.cssText = 'position: fixed; left: -100000px; top: 0;'
  document.body.append(host)
  const findings: Finding[] = []
  const seen = new Set<string>()
  try {
    for (const slide of deck.slides) {
      host.innerHTML = renderSlide(slide, { kind: documentType(deck.page) })
      const page = host.querySelector<HTMLElement>('.slide')
      if (!page) continue
      for (const { element, role, ratio } of roleContrastIn(page)) {
        const from = Number(element.dataset.from)
        const line = input.text
          .slice(0, slide.from + (Number.isFinite(from) ? from : 0))
          .split('\n').length
        const detail = `--koma-${role}: ${ratio.toFixed(2)}:1`
        const key = `${line}:${detail}`
        if (seen.has(key)) continue
        seen.add(key)
        findings.push({ level: 'note', code: 'role-contrast', line, detail })
      }
    }
  } finally {
    host.remove()
  }
  return findings
}

/** What would make the export not whole: a picture, a diagram, a theme or its left-out rules. */
async function problems(input: ExportInput): Promise<ExportProblem[]> {
  const problem = admissionProblem(input)
  if (problem) return [problem]
  let deck: Document
  let animationContext: AnimationPlan | undefined
  let pdf: PdfExport
  let mathRenderer: Awaited<ReturnType<typeof deckOf>>['mathRenderer']
  try {
    ;({ deck, animationContext, pdf, mathRenderer } = await preparedDeck(input))
  } catch (error) {
    if (error instanceof ThemeProblem) return [{ code: 'theme-folder', detail: error.message }]
    if (error instanceof ExportValidationError)
      return error.problems.map((detail) => ({ code: 'invalid-document', detail }))
    throw error
  }
  const found: ExportProblem[] = [
    ...pdf.problems.map((problem) => ({ ...problem, code: 'missing-picture' as const })),
    ...(await preparedDeck(input)).themeCss,
  ]
  const tables = new Map(input.tables ?? [])
  for (const problem of tableProblems(deck.slides, tables))
    if (problem.level === 'error')
      found.push({
        page: problem.page,
        code: 'table-resource',
        detail: problem.message,
        ...(problem.line === undefined ? {} : { line: problem.line }),
      })
  const host = document.createElement('div')
  host.style.cssText = 'position: fixed; left: -100000px; top: 0;'
  document.body.append(host)
  for (const [index, slide] of deck.slides.entries()) {
    host.innerHTML = renderSlide(slide, {
      mathRenderer,
      base: input.base,
      images: pdf.images,
      tables,
      kind: documentType(deck.page),
      animationContext: animationContext?.sheets.get(slide.content),
    })
    try {
      await requireTextFonts(host)
    } catch (error) {
      found.push({
        page: index + 1,
        code: 'text-font',
        detail: error instanceof Error ? error.message : String(error),
      })
    }
    const math = await typesetMath(host, { renderer: mathRenderer })
    for (const issue of math.issues)
      found.push({ page: index + 1, code: 'math-error', detail: `${issue.tex}: ${issue.detail}` })
    for (const failed of host.querySelectorAll<HTMLElement>('.diagram-error'))
      found.push({ page: index + 1, code: 'diagram-error', detail: failed.title })
    // The page's pictures decode together; each that does not is said in the page's order.
    const images = [...host.querySelectorAll('img')]
    const loaded = await Promise.all(
      images.map((img) =>
        img.decode().then(
          () => true,
          () => false,
        ),
      ),
    )
    for (const [at, img] of images.entries())
      if (!loaded[at])
        found.push({
          page: index + 1,
          code: 'missing-picture',
          detail: decodeURI(img.src.replace(input.base, '')),
        })
  }
  host.remove()
  return found
}

/** How a koma is named in a report: its id, else its slot or name, else what it is. */
function komaName(el: HTMLElement): string {
  if (el.id) return `#${el.id}`
  if (el.matches('.koma-split')) return 'split, with no room left'
  return el.dataset.slot ?? el.dataset.name ?? (el.matches('.box, .koma') ? 'box' : 'slot')
}

/** A box by its tag or slot, and its `#id` when it has one: `title`, `box #memo`. */
function boxName(el: HTMLElement) {
  if (!el.matches('.slot, .koma')) return komaName(el)
  const kind =
    el.dataset.slot ?? el.dataset.tag ?? el.dataset.name ?? (el.matches('.koma') ? 'box' : 'slot')
  return el.id ? `${kind} #${el.id}` : kind
}

/**
 * CLI-008: what `problems` finds, and the text that runs out of its slot or koma as the deck is
 * drawn, after it has been made as small as it goes (LYT-017), by page, koma and line.
 */
async function layout(input: ExportInput): Promise<ExportProblem[]> {
  const found = await problems(input)
  if (
    found.some(
      (problem) =>
        problem.code === 'unsupported-document' ||
        problem.code === 'theme-folder' ||
        problem.code === 'math-error' ||
        problem.code === 'text-font' ||
        problem.code === 'invalid-document',
    )
  )
    return found
  const { deck, animationContext, pdf, mathRenderer } = await preparedDeck(input)
  const host = document.createElement('div')
  // Preserve content visibility for text measurement without exposing the temporary clone.
  host.inert = true
  host.setAttribute('aria-hidden', 'true')
  host.style.cssText = 'position: fixed; left: -100000px; top: 0;'
  host.style.setProperty('--page-width', `${deck.page.width}px`)
  host.style.setProperty('--page-height', `${deck.page.height}px`)
  document.body.append(host)
  try {
    for (const [index, slide] of deck.slides.entries()) {
      host.innerHTML = renderSlide(slide, {
        mathRenderer,
        base: input.base,
        images: pdf.images,
        tables: new Map(input.tables ?? []),
        kind: documentType(deck.page),
        animationContext: animationContext?.sheets.get(slide.content),
      })
      const section = host.querySelector<HTMLElement>('.slide')
      if (!section) continue
      /** The line an element written in the file starts on, when it is one. */
      const lineOf = (element: HTMLElement | null | undefined) => {
        const from = Number(element?.dataset.from)
        return element?.dataset.from !== undefined && Number.isFinite(from)
          ? { line: input.text.slice(0, slide.from + from).split('\n').length }
          : {}
      }
      await requireMath(host, { renderer: mathRenderer })
      await Promise.all(
        [...section.querySelectorAll('img')].map((img) => img.decode().catch(() => undefined)),
      )
      // Laid out first, so the browser knows which fonts to load, as the export measures it.
      section.getBoundingClientRect()
      await requirePhraseBreaks(section)
      await requireTextFonts(host)
      await document.fonts.ready
      for (const font of await missingFontsIn(section))
        found.push({ page: index + 1, code: 'font-unavailable', detail: missingFontDetail(font) })
      // A weight the bundled font has no face for is drawn in the nearest one (THM-015).
      for (const weight of unavailableWeightsIn(section))
        found.push({
          page: index + 1,
          code: 'font-weight-unavailable',
          detail: unavailableWeightDetail(weight),
        })
      fitSlots(section)
      for (const { element, target } of generatedTextCollisions(section)) {
        found.push({
          page: index + 1,
          code: 'text-overlap',
          detail: `${komaName(element)} overlaps ${target}`,
          ...lineOf(element),
        })
      }
      for (const { element, share } of fittedTextIn(section)) {
        const room = fullSizeRoom(element)
        found.push({
          page: index + 1,
          code: 'text-shrunk',
          detail: `${boxName(element)} fit factor ${Number((share * 100).toFixed(1))}%: ${fullSizeAdvice(room)}`,
          ...lineOf(element),
          ...(room.widen === undefined ? {} : { widen: { px: room.widen } }),
          ...(room.taller === undefined ? {} : { taller: { px: room.taller } }),
          ...(room.both ? { both: true as const } : {}),
        })
      }
      // A callout's marker that takes more than a quarter of its room (LANG-028).
      for (const element of section.querySelectorAll<HTMLElement>(
        '.koma[data-tag="callout"][data-marker][data-from]',
      )) {
        const { column, inner } = markerRoom(element)
        if (!longMarker(column, inner)) continue
        found.push({
          page: index + 1,
          code: 'long-marker',
          detail: `${komaName(element)} marker takes ${Math.round((column / inner) * 100)}% of its width`,
          ...lineOf(element),
        })
      }
      // Flow columns say what does not fit them, by the item and its container, and a
      // `column-fill` with no height to fill (LYT-021).
      for (const { code, element, detail } of columnFindings(section))
        found.push({
          page: index + 1,
          code,
          detail,
          ...(code === 'column-fill-unused' ? { level: 'note' as const } : {}),
          ...lineOf(element.closest<HTMLElement>('[data-from]')),
        })
      // Inspect each source koma's own bounds, including nested ones (LANG-008), and split
      // regions (LANG-023). A split with no room left after its holder's text is said too.
      for (const el of section.querySelectorAll<HTMLElement>(
        '.slot, .koma[data-from], .koma-split, .koma-footer-group',
      )) {
        const split = el.classList.contains('koma-split')
        // A line has no text frame (INS-013, INS-015); flow columns say `column-overflow`.
        if (el.matches('.line, [data-flow-columns], [data-flow-columns] *')) continue
        if (
          split
            ? el.clientHeight >= 1 && el.clientWidth >= 1
            : el.clientHeight === 0 || (!overflows(el) && !horizontalTextOverflow(el))
        )
          continue
        // Its place in its page's text, from where the page starts in the file; a split's is its
        // first region's.
        const at = split
          ? (el.firstElementChild as HTMLElement | null)
          : el.matches('.koma-footer-group')
            ? el.querySelector<HTMLElement>(':scope > .koma[data-from]')
            : el
        found.push({
          page: index + 1,
          code: 'overflow',
          detail: komaName(at ?? el),
          ...lineOf(at),
        })
      }
    }
  } finally {
    cancelMath(host)
    host.remove()
  }
  return found
}

/**
 * THM-013: the fonts the drawn deck names that this computer does not have, each said once with
 * the first page that asks for it. A warning only: the deck is drawn with the fallback.
 */
async function fontFindings(input: ExportInput): Promise<Finding[]> {
  const { deck, animationContext, pdf, mathRenderer } = await preparedDeck(input)
  const host = document.createElement('div')
  host.inert = true
  host.setAttribute('aria-hidden', 'true')
  host.style.cssText = 'position: fixed; left: -100000px; top: 0;'
  host.style.setProperty('--page-width', `${deck.page.width}px`)
  host.style.setProperty('--page-height', `${deck.page.height}px`)
  document.body.append(host)
  const said = new Map<string, Finding>()
  try {
    for (const [index, slide] of deck.slides.entries()) {
      host.innerHTML = renderSlide(slide, {
        mathRenderer,
        base: input.base,
        images: pdf.images,
        tables: new Map(input.tables ?? []),
        kind: documentType(deck.page),
        animationContext: animationContext?.sheets.get(slide.content),
      })
      const section = host.querySelector<HTMLElement>('.slide')
      if (!section) continue
      section.getBoundingClientRect()
      await requireTextFonts(host)
      await document.fonts.ready
      for (const font of await missingFontsIn(section))
        if (!said.has(font.family.toLowerCase()))
          said.set(font.family.toLowerCase(), {
            level: 'warning',
            code: 'font-unavailable',
            detail: `${missingFontDetail(font)} (page ${index + 1})`,
          })
    }
  } finally {
    host.remove()
  }
  return [...said.values()]
}

async function base64(blob: Blob): Promise<string> {
  const bytes = new Uint8Array(await blob.arrayBuffer())
  // The browser's own encoder where it has one, many times faster than building a string.
  const encode = (bytes as Uint8Array & { toBase64?: () => string }).toBase64
  if (encode) return encode.call(bytes)
  let text = ''
  for (let i = 0; i < bytes.length; i += 0x8000)
    text += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  return btoa(text)
}

// The maths engine every deck with formulas needs loads while the first deck is read and made
// ready, rather than after, when its first formula is drawn.
void import('../../render/math/mathjax-svg').catch(() => {})

const api = {
  /** The exact package validator shared by Web/native, operating on approved bytes only. */
  themePackage: async (input: { reference: string; files: { path: string; bytes: number[] }[] }) =>
    collectThemePackage(input.reference, {
      approvedRaw: new Map(input.files.map((file) => [file.path, new Uint8Array(file.bytes)])),
    }).map((file) => ({ path: file.path, bytes: [...file.bytes] })),
  problems,
  /** What the drawing finds, for `koma check --layout` (CLI-008). */
  layout,
  /** Semantic diagnostics resolved with the same checked folder layouts as drawing. */
  findings: async (input: ExportInput) => {
    const { deck, animationContext } = await preparedDeck(input, false)
    const themeFiles = new Map(input.theme?.text ?? [])
    const themeDocument = themeFiles.get('theme.koma')
    const themeCssSource =
      themeDocument === undefined
        ? (themeFiles.get('theme.css') ?? '')
        : readKomaTheme(themeDocument, themeCssFiles(themeFiles)).css
    const cssMotion = scanDeckCssMotion(deck, {
      source: input.text,
      base: input.base,
      animationContext,
      surveyOthers: input.staticOutput,
    })
    const staticAnimation =
      input.staticOutput &&
      (deck.slides.some(hasScopedKeyframes) || hasKeyframesSource(themeCssSource)) &&
      (!cssMotion.stepped || cssMotion.otherAnimation)
    return [
      ...deck.findings,
      ...cssMotion.findings,
      ...(input.roleContrast ? roleContrastFindings(deck, input) : []),
      ...(staticAnimation
        ? [
            {
              level: 'warning' as const,
              code: 'animation-static' as const,
              detail: 'Animation is omitted from static output; the base style is used.',
            },
          ]
        : []),
      ...tableProblems(deck.slides, new Map(input.tables ?? []))
        .filter((problem) => problem.level === 'warning')
        .map((problem) => ({
          level: 'warning' as const,
          code:
            problem.code === 'bad-value'
              ? ('bad-value' as const)
              : problem.code === 'chart-not-number'
                ? ('chart-not-number' as const)
                : ('csv-uneven' as const),
          ...(problem.line === undefined ? {} : { line: problem.line }),
          // Widths that do not name each CSV column are said as the parser says them (TBL-007).
          detail: problem.code === 'bad-value' ? 'widths' : problem.message,
        })),
      ...(input.fonts ? await fontFindings(input) : []),
    ]
  },
  /** One HTML file that plays by itself (EXP-004). */
  html: async (input: ExportInput) => {
    const prepared = await preparedDeck(input)
    const deck = shownDeck(prepared.deck)
    const images = requirePdfReady(prepared.pdf)
    return buildHtml(deck, {
      mathRenderer: prepared.mathRenderer,
      base: input.base,
      images,
      tables: requireTablesReady(deck, input),
      title: exportTitle(deckTitle(prepared.deck), input.name),
      animationContext: prepared.animationContext,
    })
  },
  /** The PowerPoint file, as base64 (EXP-002). */
  pptx: (input: ExportInput) => pptx(input),
  /**
   * The command line's PowerPoint: the file, or, when a page holds something PowerPoint cannot
   * keep as drawn, that page and what, so nothing is written (CLI-007). What it writes with a
   * caution, as line ends not held to their box (INS-014), comes back in the app's English words.
   */
  pptxOrRefusal: async (
    input: ExportInput,
  ): Promise<{ pptx: string; cautions: string[] } | { problems: ExportProblem[] }> => {
    try {
      const { file, unheld, plain, alt, charts, columns } = await drawnPptx(input)
      return {
        pptx: file,
        cautions: pptxCautions({ unheld, plain, alt, charts, columns }, sayEnglish),
      }
    } catch (error) {
      if (!isPptxLimit(error)) throw error
      return {
        problems: [
          { page: error.page, code: 'pptx-limit', detail: `${error.what}. Use ${error.keep}.` },
        ],
      }
    }
  },
  /**
   * The deck laid out for printing, as the PDF export prints it (EXP-001); resolves when it is
   * ready, where the browser's print dialog would open. The command line then prints the page.
   */
  print: async (
    input: ExportInput,
    options: {
      mathText?: boolean
      layout?: PdfLayout
      includeSkipped?: boolean
      includeSteps?: boolean
    } = {},
  ) => {
    const prepared = await preparedDeck(input)
    const deck = options.includeSkipped ? prepared.deck : shownDeck(prepared.deck)
    const images = requirePdfReady(prepared.pdf)
    const tables = requireTablesReady(deck, input)
    // The browser titles the PDF metadata by the document title (SLD-010).
    document.title = exportTitle(deckTitle(prepared.deck), input.name) || 'main'
    return new Promise<void>((ready, reject) => {
      window.print = () => ready()
      render(
        () => (
          <PrintDeck
            mathRenderer={prepared.mathRenderer}
            deck={deck}
            base={input.base}
            images={images}
            tables={tables}
            animationContext={prepared.animationContext}
            layout={options.layout}
            includeSteps={options.includeSteps}
            mathText={options.mathText}
            onDone={() => {}}
            onError={reject}
          />
        ),
        document.body,
      )
    })
  },
}

declare global {
  interface Window {
    komaExport?: typeof api
  }
}
window.komaExport = api
