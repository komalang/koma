/** `koma theme freeze`: a validated theme copied and pinned beside the deck. */
import { ThemeFreezeConflict } from '../theme-freeze-conflict'
import type { FrozenTheme } from '../theme-snapshot'
import { type Env, Failure, hostFailure } from './common'

export async function freezeTheme(
  env: Env,
  file: string,
  ifVersion: string | undefined,
  json: boolean,
) {
  if (!env.freezeTheme) throw new Failure('io', 'theme freezing is unavailable')
  let result: FrozenTheme
  try {
    result = await env.freezeTheme(file, ifVersion)
  } catch (error) {
    if (error instanceof ThemeFreezeConflict)
      throw new Failure('digest-mismatch', error.message, { digest: error.version })
    if ((error as { code?: string }).code === 'no-theme')
      throw new Failure('no-theme', (error as Error).message)
    throw hostFailure('theme freeze', error)
  }
  const { version: digest, digest: themeDigest, ...snapshot } = result
  env.stdout(
    json
      ? `${JSON.stringify({ file, digest, themeDigest, ...snapshot })}\n`
      : `${result.reference}\n`,
  )
  return 0
}
