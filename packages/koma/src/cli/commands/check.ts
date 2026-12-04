/** `koma check` (CLI-010): lint and format together, as Biome's check; --layout draws as well. */

import type { Finding } from '../../core/lang/core'
import { deckCssText, readDeckCss } from '../../core/lang/css/deck-css'
import { findingFixIsSafe } from '../../core/lang/format/fix-safety'
import { readWritten } from '../../core/lang/text'
import { makeFixes } from '../../core/model/finding-fixes'
import { writeText } from '../../io/public/text-format'
import {
  type Env,
  Failure,
  type Loaded,
  load,
  type PackageSource,
  standardForm,
  standardFormCause,
  versionOf,
  writeBack,
} from './common'
import { draw, namedBrowser, refuseMissingTheme } from './draw'
import {
  advised,
  type FormatFinding,
  type LayoutFinding,
  largePictureFindings,
  lintFindings,
  type PackageFinding,
  readDeckTheme,
  said,
  styleSheets,
  type ThemeCssFinding,
  themeCssFindings,
  unreadThemeLayouts,
} from './findings'

const MOTION_DECLARATION = /\b(?:transition|animation)(?:-[a-z-]+)?\s*:/u

type Fixable = { code: string; fix?: Finding['fix']; safe?: boolean | undefined }

/** Whether a finding has a fix that keeps the meaning unless `unsafe` allows the others. */
const fixable = (f: object, unsafe: boolean): f is Fixable & { fix: Finding['fix'] & object } =>
  'fix' in f && !!f.fix && (unsafe || findingFixIsSafe(f as Fixable))

/**
 * Each fix the linter is sure of (LANG-005), applied once; overlapping ones are left. Only the
 * fixes that keep the meaning, unless `unsafe` (CLI-010). The app's "Apply safe fixes" makes the
 * same ones (FP-029).
 */
function applyFixes(
  text: string,
  findings: readonly (Finding | LayoutFinding | PackageFinding)[],
  unsafe: boolean,
) {
  return makeFixes(
    text,
    findings.flatMap((f) => (fixable(f, unsafe) ? [f.fix] : [])),
  )
}

/**
 * CLI-010: lint and format together, as Biome's check. Without --write nothing is written and a
 * source not in the standard form is one more warning; with --write the linter's safe fixes and
 * the standard form are written first, and what remains is reported. --unsafe with --write also
 * makes the fixes that may change the meaning. --layout draws the deck as well (CLI-008).
 */
export async function check(
  env: Env,
  file: string,
  options: {
    layout: boolean
    write: boolean
    unsafe?: boolean | undefined
    json: boolean
    browser?: string | undefined
  },
  packageSource?: PackageSource & Loaded,
) {
  const { layout, write, json } = options
  const unsafe = options.unsafe ?? false
  if (unsafe && !write) throw new Failure('usage', 'koma check: --unsafe is for --write')
  if (options.browser !== undefined && !layout)
    throw new Failure('usage', 'koma check: --browser is for --layout')
  const browser = layout ? namedBrowser(env, options.browser) : {}
  const read = packageSource ?? load(env, file)
  let { text, version } = read
  let changed = false
  if (write) {
    const fixed = applyFixes(text, lintFindings(file, text, false, packageSource), unsafe)
    const { out, skipped } = standardForm(fixed, unsafe)
    for (const f of skipped)
      env.stderr(said(file, { ...f, detail: `left as written ${f.detail ?? ''}`.trim() }))
    if (out !== text) {
      version = versionOf(
        await writeBack(
          env,
          'check',
          file,
          read,
          writeText(out, read.format),
          packageSource !== undefined,
        ),
      )
      text = out
      changed = true
    }
  }
  const sheets = await styleSheets(env, file, text, packageSource)
  // Read for --layout as well: a drawing that stops early leaves these findings, by the theme.
  const theme = readDeckTheme(env, file, text, packageSource)
  let findings: (Finding | LayoutFinding | PackageFinding | FormatFinding | ThemeCssFinding)[] =
    lintFindings(file, text, layout, packageSource, sheets, theme)
  if (layout) {
    if (!packageSource) refuseMissingTheme('check', file, text)
    const result = await draw(env, {
      file,
      text,
      to: 'layout',
      ...browser,
      ...(packageSource ? { packageAssets: packageSource.assets } : {}),
    })
    if (!('problems' in result)) throw new Failure('internal', 'koma check: no findings came back')
    // When a folder theme was resolved for drawing, use that same semantic model.
    if (result.findings !== undefined) findings = [...result.findings]
    for (const { page, code, detail, line, widen, taller, both, level } of result.problems) {
      // Said below at the rule's place in the theme, as without --layout (THM-005).
      if (code === 'theme-css') continue
      findings.push({
        level: level ?? 'warning',
        code,
        ...(page === undefined ? {} : { page }),
        ...(line === undefined ? {} : { line }),
        detail,
        ...(widen === undefined ? {} : { widen }),
        ...(taller === undefined ? {} : { taller }),
        ...(both ? { both } : {}),
      })
    }
    findings.push(...largePictureFindings(env, file, text, packageSource))
  } else if (env.exportDeck) {
    const documentCss = deckCssText(readDeckCss(text), sheets).css
    const folder = /[/\\]/u.test(readWritten(text).settings.theme ?? '')
    const themeSource = theme && 'source' in theme ? theme.source : ''
    const linkedTheme = readDeckCss(themeSource).pieces.some((piece) => piece.kind === 'file')
    const needRoles =
      /--(?:slide|koma)-(?:primary|secondary)\b/u.test(text + documentCss) ||
      (folder &&
        (!themeSource ||
          linkedTheme ||
          /--(?:slide|koma)-(?:primary|secondary)\b/u.test(themeSource)))
    const needMotion =
      /\bstep\s*=/u.test(text) &&
      (MOTION_DECLARATION.test(documentCss) ||
        (folder && (!themeSource || linkedTheme || MOTION_DECLARATION.test(themeSource))))
    if (needRoles || needMotion) {
      try {
        const result = await draw(env, {
          file,
          text,
          to: needRoles ? 'role-findings' : 'motion-findings',
          ...(packageSource ? { packageAssets: packageSource.assets } : {}),
        })
        if (result.findings)
          findings.push(
            ...result.findings.filter(
              ({ code }) => code === 'role-contrast' || code === 'step-css-motion-not-exported',
            ),
          )
        else env.stderr(`${file}: note: CSS style findings could not be inspected.\n`)
      } catch {
        env.stderr(
          `${file}: note: ${needRoles ? 'Role contrast' : 'CSS motion'} could not be inspected.\n`,
        )
      }
    }
  }
  findings.push(...themeCssFindings(env, file, text, packageSource, theme))
  findings.push(...unreadThemeLayouts(env, file, text, packageSource))
  const cause = write ? undefined : standardFormCause(text)
  if (cause)
    findings.push({
      level: 'warning',
      code: 'not-formatted',
      detail: `not in the standard form, ${cause}; koma check --write puts it there`,
    })
  // Fixes that may change the meaning, left by --write without --unsafe (CLI-010).
  const unsafeLeft =
    write && !unsafe ? findings.filter((f) => fixable(f, true) && !findingFixIsSafe(f)).length : 0
  if (unsafeLeft)
    env.stderr(
      `${file}: left ${unsafeLeft} ${unsafeLeft === 1 ? 'fix' : 'fixes'} that may change the meaning; koma check --write --unsafe makes them, or choose each in the app\n`,
    )
  if (json)
    env.stdout(
      `${JSON.stringify({ file, ...(write ? { previous: read.version, changed } : {}), ...(unsafeLeft ? { unsafeLeft } : {}), digest: version, findings: advised(findings) })}\n`,
    )
  else {
    for (const f of findings) env.stdout(said(file, f))
    if (changed) env.stdout(`${file}: fixed and formatted\n`)
  }
  return findings.some((f) => f.level !== 'note') ? 1 : 0
}
