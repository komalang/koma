/**
 * `koma export` (CLI-006, CLI-007): the deck drawn as the app draws it, to HTML, PDF or
 * PowerPoint, or a picture per page.
 */
import { basename, resolve } from 'node:path'
import { type Finding, UNRESOLVED } from '../../core/lang/core'
import { readKomaTheme } from '../../core/lang/semantics/pages/koma-theme'
import { readText as readKoma } from '../../core/lang/text'
import {
  type PdfExportOptions,
  type PdfLayout,
  parsePdfLayout,
} from '../../core/model/resources/pdf-layout'
import { shippedThemeSource } from '../../core/model/themes/official-themes'
import { DEFAULT_THEME } from '../../core/model/themes/theme'
import type { ExportJob, Format } from '../browser'
import {
  type Env,
  Failure,
  load,
  type PackageSource,
  reportCleanupWarning,
  saveBytes,
} from './common'
import { draw, namedBrowser, refuseMissingTheme } from './draw'
import { advised, problemAdvice, said } from './findings'

const FORMATS: readonly Format[] = ['html', 'pdf', 'pptx']

/** `1,3-4` as page numbers. */
function pageList(written: string): number[] {
  const pages = new Set<number>()
  for (const part of written.split(',')) {
    const m = /^\s*(\d+)\s*(?:-\s*(\d+))?\s*$/.exec(part)
    if (!m) throw new Failure('usage', `koma export: --pages is like 1,3-4, not ${written}`)
    const from = Number(m[1])
    const to = Number(m[2] ?? m[1])
    if (from < 1 || to < from) throw new Failure('usage', `koma export: no pages ${part.trim()}`)
    for (let n = from; n <= to; n++) pages.add(n)
  }
  return [...pages].sort((a, b) => a - b)
}

/**
 * Refuses a deck with what can only be drawn as a stand-in (CLI-007); says on stderr, and returns,
 * the findings that are drawn but worth knowing.
 */
function refuseUnresolved(
  env: Env,
  verb: string,
  file: string,
  text: string,
  version: string,
): Finding[] {
  if (!/\.(?:koma|komadoc)$/i.test(file)) return []
  const themeDocument = basename(file) === 'theme.koma' ? readKomaTheme(text) : undefined
  const themeName = readKoma(text).settings.theme ?? DEFAULT_THEME
  const shipped = shippedThemeSource(themeName)
  const official = shipped === undefined ? undefined : readKomaTheme(shipped)
  const selectedTheme = themeDocument ?? official
  const parsed = readKoma(text, selectedTheme?.komaLayouts, selectedTheme?.komaTags)
  const findings = parsed.findings
  const unresolved = findings.filter((f) => UNRESOLVED.has(f.code))
  if (unresolved.length) {
    for (const f of unresolved) env.stderr(said(file, f))
    throw new Failure(
      'incomplete',
      `koma ${verb}: ${file} has what can only be drawn as a stand-in`,
      { digest: version, findings: advised(unresolved) },
    )
  }
  const advisory = findings.filter(
    (f) =>
      f.code === 'complex-title-content' ||
      (f.code === 'unknown-tag' && !/[/\\]/.test(parsed.settings.theme ?? '')),
  )
  for (const f of advisory) env.stderr(said(file, f))
  return advisory
}

/** Return the diagnostics of the same theme-resolved model as the emitted pages. */
function resolvedAdvisories(
  env: Env,
  file: string,
  before: Finding[],
  resolved?: readonly Finding[],
) {
  if (!resolved) return before
  const findings = resolved.filter(
    (finding) =>
      [
        'unknown-tag',
        'complex-title-content',
        'csv-uneven',
        'chart-not-number',
        'animation-static',
        'step-css-motion-not-exported',
        'font-unavailable',
      ].includes(finding.code) ||
      // A CSV table's widths are counted against its columns once the CSV is read (TBL-007).
      (finding.code === 'bad-value' && finding.detail === 'widths'),
  )
  for (const finding of findings)
    if (
      !before.some(
        (old) =>
          old.code === finding.code && old.line === finding.line && old.detail === finding.detail,
      )
    )
      env.stderr(said(file, finding))
  return findings
}

/** What each output ending is drawn to (CLI-007). */
const ENDINGS: Record<string, Format> = { '.html': 'html', '.pdf': 'pdf', '.pptx': 'pptx' }

interface ConvertOptions {
  to: string | undefined
  out: string | undefined
  pages: string | undefined
  handout?: string | undefined
  includeSkipped?: boolean | undefined
  steps?: boolean | undefined
  browser: string | undefined
  force: boolean
  json: boolean
}

/**
 * The deck read, refused when its theme is missing or it has unresolved findings, and drawn to
 * `to` by the browser: what `export` writes from, as a file or as pictures.
 */
async function drawDeck(
  env: Env,
  file: string,
  options: ConvertOptions,
  packageSource: PackageSource | undefined,
  to: ExportJob['to'],
  pages?: number[],
  pdf?: PdfExportOptions,
) {
  const browser = namedBrowser(env, options.browser)
  const { version, text } = packageSource ?? load(env, file)
  refuseMissingTheme('export', file, text)
  const findings = refuseUnresolved(env, 'export', file, text, version)
  const result = await draw(env, {
    file,
    text,
    to,
    ...browser,
    ...(packageSource ? { packageAssets: packageSource.assets } : {}),
    ...(pages ? { pages } : {}),
    ...(pdf?.layout ? { pdfLayout: pdf.layout } : {}),
    ...(pdf?.includeSkipped ? { includeSkipped: true } : {}),
    ...(pdf?.includeSteps ? { includeSteps: true } : {}),
  })
  return { version, findings, result }
}

/** The options only a PDF has, refused for any other output (CLI-007). */
function refuseOutsidePdf(options: ConvertOptions) {
  const named = [
    options.handout !== undefined && '--handout',
    options.includeSkipped && '--include-skipped',
    options.steps && '--steps',
  ].find(Boolean)
  if (named) throw new Failure('usage', `koma export: ${named} is only supported for PDF output`)
}

/** Each problem that stopped the drawing, on stderr with how to fix it. */
function reportProblems(
  env: Env,
  file: string,
  problems: readonly { page?: number | undefined; code: string; detail: string }[],
) {
  for (const p of problems)
    env.stderr(
      `${file}${p.page ? ` page ${p.page}` : ''}: ${p.code} ${p.detail}${problemAdvice(p)}\n`,
    )
}

/**
 * CLI-007: the deck drawn as the app draws it, to HTML, PDF or PowerPoint chosen by the ending
 * of -o, or with --to png a picture per page into a folder (CLI-006). Nothing is written when
 * the drawing is not whole, and nothing is written over without --force.
 */
export async function convert(
  env: Env,
  file: string,
  options: ConvertOptions,
  packageSource?: PackageSource,
) {
  const { to, out, pages, force, json } = options
  if (to !== undefined && to !== 'png' && !FORMATS.includes(to as Format))
    throw new Failure('usage', `koma export: --to is one of ${[...FORMATS, 'png'].join(', ')}`)
  if (!out) throw new Failure('usage', 'koma export: -o <out> names where it goes')
  if (to === 'png') refuseOutsidePdf(options)
  if (to === 'png') return await pictures(env, file, out, pages, options, packageSource)
  if (pages !== undefined)
    throw new Failure('usage', 'koma export: --pages draws pictures, with --to png')
  const ending = /\.[^./\\]*$/.exec(out)?.[0]?.toLowerCase() ?? ''
  const format = ENDINGS[ending]
  if (!format)
    throw new Failure(
      'usage',
      'koma export: -o ends in .html, .pdf or .pptx; for pictures, use --to png and a folder',
    )
  if (to !== undefined && to !== format)
    throw new Failure('usage', `koma export: --to ${to} does not match ${out}`)
  if (format !== 'pdf') refuseOutsidePdf(options)
  let pdfLayout: PdfLayout | undefined
  if (options.handout !== undefined) {
    pdfLayout = parsePdfLayout(options.handout)
    if (!pdfLayout)
      throw new Failure(
        'usage',
        'koma export: --handout is slides, notes, 2 (handout-2), or 4 (handout-4)',
      )
  }
  if (resolve(out) === resolve(file) || env.sameFile?.(file, out))
    throw new Failure('usage', 'koma export: output must not replace the input')
  if (env.exists(out) && !force)
    throw new Failure('exists', `koma export: ${out} is there already (--force writes over it)`)
  const {
    version,
    findings: unresolved,
    result,
  } = await drawDeck(env, file, options, packageSource, format, undefined, {
    layout: pdfLayout,
    includeSkipped: options.includeSkipped,
    includeSteps: options.steps,
  })
  if ('problems' in result) {
    reportProblems(env, file, result.problems)
    // A page the format cannot hold as drawn is refused like a substitute look (CLI-007).
    const held = result.problems.every((p) => p.code === 'pptx-limit')
    throw new Failure(
      'incomplete',
      held
        ? `koma export: ${out} cannot hold ${file} as drawn; nothing was written`
        : `koma export: ${file} was not drawn whole`,
      { digest: version, findings: advised(result.problems) },
    )
  }
  const findings = resolvedAdvisories(env, file, unresolved, result.findings)
  if (!('bytes' in result)) throw new Failure('internal', 'koma export: no file came back')
  saveBytes(env, out, result.bytes, !force)
  // What the file holds differently, as line ends PowerPoint does not hold to their box, is said
  // in the app's sentence, once for the deck; it never refuses the export (INS-014).
  const cautions = result.cautions ?? []
  for (const caution of cautions) env.stderr(`${file}: warning: ${caution}\n`)
  if (json)
    env.stdout(
      `${JSON.stringify({ file, digest: version, out, findings: advised(findings), ...(cautions.length ? { cautions } : {}) })}\n`,
    )
  return 0
}

/**
 * The deck's PDF as `export` draws it (CLI-007, EXP-001), from `text`, the source a page holds,
 * with its pictures and theme read beside `file`: what the desktop app saves (NAT-002). Refused,
 * and nothing returned, where `export` would write nothing.
 */
export async function pdfOf(
  env: Env,
  file: string,
  text: string,
  options?: PdfExportOptions,
  packageBytes?: Uint8Array,
): Promise<Uint8Array> {
  // What is said on stderr is also why, when nothing comes back, for the app to show (NAT-002).
  const said: string[] = []
  const listening: Env = {
    ...env,
    stderr: (line) => {
      said.push(line.trimEnd())
      env.stderr(line)
    },
  }
  const refused = (failure: Failure) =>
    new Failure(failure.reason, [...said, failure.message].join('\n'), failure.more)
  try {
    let packageAssets:
      | readonly import('../../io/public/document-files').DocumentByteFile[]
      | undefined
    if (/\.komadoc$/i.test(file)) {
      try {
        const [{ readKomaDoc }, { localFiles }] = await Promise.all([
          import('../../io/public/komadoc-archive'),
          import('../local-files'),
        ])
        const raw = packageBytes ?? (await (await localFiles(file)).read(basename(file))).bytes
        const opened = await readKomaDoc(raw)
        packageAssets = opened.assets
      } catch (error) {
        throw new Failure(
          'io',
          `koma export: cannot read ${file}: ${error instanceof Error ? error.message : String(error)}`,
        )
      }
    }
    refuseMissingTheme('export', file, text)
    refuseUnresolved(listening, 'export', file, text, '')
    const result = await draw(listening, {
      file,
      text,
      ...(packageAssets ? { packageAssets } : {}),
      to: 'pdf',
      ...(options?.layout ? { pdfLayout: options.layout } : {}),
      ...(options?.includeSkipped ? { includeSkipped: true } : {}),
      ...(options?.includeSteps ? { includeSteps: true } : {}),
    })
    if ('problems' in result) {
      reportProblems(listening, file, result.problems)
      throw new Failure('incomplete', `koma export: ${file} was not drawn whole`)
    }
    if (!('bytes' in result)) throw new Failure('internal', 'koma export: no file came back')
    return result.bytes
  } catch (error) {
    throw error instanceof Failure ? refused(error) : error
  }
}

/**
 * CLI-006: a PNG per page, as the PDF prints it, named after the file and its page
 * (`talk-01.png`). None is written over unless --force; nothing is written when the drawing is
 * not whole, or when a page asked for is not there.
 */
async function pictures(
  env: Env,
  file: string,
  out: string,
  pages: string | undefined,
  options: ConvertOptions,
  packageSource?: PackageSource,
) {
  const { force, json } = options
  const wanted = pages === undefined ? undefined : pageList(pages)
  const {
    version,
    findings: unresolved,
    result,
  } = await drawDeck(env, file, options, packageSource, 'png', wanted)
  if ('problems' in result) {
    reportProblems(env, file, result.problems)
    throw new Failure('incomplete', `koma export: ${file} was not drawn whole`, {
      version,
      findings: advised(result.problems),
    })
  }
  const findings = resolvedAdvisories(env, file, unresolved, result.findings)
  if (!('pictures' in result)) throw new Failure('internal', 'koma export: no pictures came back')
  const drawn = result.pictures.map((p) => p.page)
  const absent = (wanted ?? []).filter((n) => !drawn.includes(n))
  if (absent.length > 0)
    throw new Failure('usage', `koma export: ${file} has no page ${absent.join(', ')}`)
  const name = file.replace(/^.*[\\/]/, '').replace(/\.[^.]*$/, '')
  // Numbered to the deck's length, so the pictures sort as the pages do.
  const digits = String(result.count).length
  const named = result.pictures.map((p) => ({
    ...p,
    path: `${out.replace(/[\\/]+$/, '')}/${name}-${String(p.page).padStart(digits, '0')}.png`,
  }))
  const there = named.filter((p) => env.exists(p.path))
  if (there.length > 0 && !force)
    throw new Failure(
      'exists',
      `koma export: ${there[0]?.path} is there already (--force writes over it)`,
    )
  try {
    env.makeFolder(out)
    for (const p of named) {
      const written = env.write(p.path, p.png, { flag: force ? 'w' : 'wx' })
      reportCleanupWarning(env, p.path, written)
    }
  } catch (error) {
    if (!force && (error as NodeJS.ErrnoException).code === 'EEXIST')
      throw new Failure('exists', `koma export: an output is there already in ${out}`)
    throw new Failure('io', `koma export: cannot write in ${out}: ${(error as Error).message}`)
  }
  if (json)
    env.stdout(
      `${JSON.stringify({ file, digest: version, out: named.map((p) => p.path), findings: advised(findings) })}\n`,
    )
  return 0
}
