/** `koma theme copy` (CLI-013): an editable local copy of a theme, without changing a document. */
import { shippedThemeSource } from '../../core/model/themes/official-themes'
import { SHIPPED_THEMES } from '../../core/model/themes/theme'
import type { CopiedTheme } from '../theme-copy'
import { type Env, Failure, hostFailure } from './common'

export async function copyTheme(env: Env, file: string, out: string | undefined, json: boolean) {
  if (!out) throw new Failure('usage', 'koma theme copy: specify -o <new-folder>')
  // A name koma does not carry is a usage error; the names come from the shipped list (CLI-013).
  if (shippedThemeSource(file) === undefined && !/\.koma$/i.test(file))
    throw new Failure(
      'usage',
      `koma theme copy: no theme named ${file}; name one of ${SHIPPED_THEMES.join(', ')}, or a theme.koma`,
    )
  if (!env.copyTheme) throw new Failure('io', 'theme copying is unavailable')
  let result: CopiedTheme
  try {
    result = await env.copyTheme(file, out)
  } catch (error) {
    throw hostFailure('theme copy', error)
  }
  env.stdout(json ? `${JSON.stringify({ file, ...result })}\n` : `${result.theme}\n`)
  return 0
}
