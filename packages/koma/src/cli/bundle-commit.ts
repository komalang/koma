/**
 * Whether the app `koma` draws with comes from the same commit as `koma` itself (CLI-007). A
 * different commit is only warned about: drawing goes on and the exit code stays the same.
 */

declare const __KOMA_CLI_COMMIT__: string | undefined

/** The commit this `koma` was built from, if its build knew one. */
export const cliCommit: string | undefined =
  typeof __KOMA_CLI_COMMIT__ === 'undefined' ? undefined : __KOMA_CLI_COMMIT__

/** A commit that says which one it is: not empty, and not the stamp's `unknown` outside git. */
const known = (commit: unknown): commit is string =>
  typeof commit === 'string' && commit !== '' && commit !== 'unknown'

/** The commit in the app's `build-info.json` text, if it has one. */
function appCommit(buildInfo: string | undefined): string | undefined {
  if (buildInfo === undefined) return undefined
  try {
    const commit = (JSON.parse(buildInfo) as { commit?: unknown } | null)?.commit
    return known(commit) ? commit : undefined
  } catch {
    return undefined
  }
}

const short = (commit: string) => commit.slice(0, 12)

/**
 * The warning for stderr when the app in `dist` and `koma` come from different commits, or
 * nothing when they match or either side does not know its commit.
 */
export function bundleMismatch(
  koma: string | undefined,
  buildInfo: string | undefined,
  dist: string,
): string | undefined {
  const app = appCommit(buildInfo)
  if (!known(koma) || app === undefined || app === koma) return undefined
  return (
    `koma: warning: the app in ${dist} was built from commit ${short(app)}, ` +
    `but koma was built from commit ${short(koma)}; ` +
    'rebuild the app with npm run build (and koma with npm run build:cli) so both match\n'
  )
}
