import { createHash } from 'node:crypto'
import { existsSync, readFileSync } from 'node:fs'

/**
 * Starts a command line built into dist-cli (CLI-001), saying in one line when that build no
 * longer fits the installed packages instead of failing with Node's module error.
 *
 * `npm run build:cli` records in dist-cli/build-info.json a fingerprint of the installed packages
 * (node_modules/.package-lock.json, which npm rewrites on every install). Each start compares it
 * with the packages installed now: when they differ the command still runs, after a warning; when
 * a package the build imports is gone, it stops with exit code 2 and says how to rebuild.
 */

const REBUILD = 'run npm run build:cli (and npm ci if node_modules is incomplete)'

/** The fingerprint of the installed packages, or nothing when there is no npm-installed tree. */
export function modulesFingerprint(lockUrl) {
  try {
    return createHash('sha256').update(readFileSync(lockUrl)).digest('hex').slice(0, 16)
  } catch {
    return undefined
  }
}

/** The fingerprint the build recorded, or nothing (a packed copy carries no build-info.json). */
function builtFingerprint(infoUrl) {
  try {
    const modules = JSON.parse(readFileSync(infoUrl, 'utf8'))?.modules
    return typeof modules === 'string' && modules !== '' ? modules : undefined
  } catch {
    return undefined
  }
}

/** Node's errors for a package or file the build imports that is not installed (any more). */
const MISSING = new Set(['ERR_MODULE_NOT_FOUND', 'ERR_PACKAGE_PATH_NOT_EXPORTED'])

/** The name Node could not load, from its message, for the one-line explanation. */
function missingName(error) {
  return /Cannot find (?:package|module) '([^']+)'/.exec(String(error?.message))?.[1]
}

export async function start(name, notBuilt) {
  const root = new URL('../', import.meta.url)
  const entry = new URL(`dist-cli/${name}.mjs`, root)
  if (!existsSync(entry)) {
    console.error(notBuilt)
    process.exitCode = 2
    return
  }
  const built = builtFingerprint(new URL('dist-cli/build-info.json', root))
  const installed = modulesFingerprint(new URL('node_modules/.package-lock.json', root))
  if (built !== undefined && installed !== undefined && built !== installed)
    console.error(
      `${name}: warning: the CLI build in dist-cli is out of date with node_modules ` +
        `(packages were installed or updated after it was built); ${REBUILD}`,
    )
  try {
    await import(entry.href)
  } catch (error) {
    if (!MISSING.has(error?.code)) throw error
    const what = missingName(error)
    console.error(
      `${name}: the CLI build in dist-cli is out of date with node_modules` +
        `${what ? ` (cannot load ${what})` : ''}; ${REBUILD}`,
    )
    process.exitCode = 2
  }
}
