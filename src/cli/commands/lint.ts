/** `koma lint` (CLI-003): what the linter finds; writes nothing. */
import { type Env, load, type PackageSource } from './common'
import {
  advised,
  lintFindings,
  readDeckTheme,
  said,
  styleSheets,
  themeCssFindings,
  unreadThemeLayouts,
} from './findings'

/**
 * What `koma lint` finds in a source read from `file` (CLI-003): the same for a file on disk and
 * for the text an editor holds for it (CLI-018).
 */
export async function sourceFindings(
  env: Env,
  file: string,
  text: string,
  packageSource?: PackageSource,
) {
  const sheets = await styleSheets(env, file, text, packageSource)
  const theme = readDeckTheme(env, file, text, packageSource)
  return [
    ...lintFindings(file, text, false, packageSource, sheets, theme),
    ...themeCssFindings(env, file, text, packageSource, theme),
    ...unreadThemeLayouts(env, file, text, packageSource),
  ]
}

/** CLI-003: what the linter finds; 1 when anything is worse than a note. Writes nothing. */
export async function lint(env: Env, file: string, json: boolean, packageSource?: PackageSource) {
  const { version, text } = packageSource ?? load(env, file)
  const findings = await sourceFindings(env, file, text, packageSource)
  if (json)
    env.stdout(`${JSON.stringify({ file, digest: version, findings: advised(findings) })}\n`)
  else for (const f of findings) env.stdout(said(file, f))
  return findings.some((f) => f.level !== 'note') ? 1 : 0
}
