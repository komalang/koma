import { realpathSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

/**
 * Returns whether the current module is being executed directly as the Node CLI
 * entrypoint, resolving symlinks on both paths so invocations through symlinked
 * directories (such as `/tmp` -> `/private/tmp` on macOS) match reliably.
 *
 * @param {string | URL} metaUrl
 * @param {string | undefined} [argv1]
 * @returns {boolean}
 */
export function isDirectExecution(metaUrl, argv1 = process.argv[1]) {
  if (!metaUrl || typeof argv1 !== 'string' || argv1.length === 0) return false
  try {
    return realpathSync(fileURLToPath(metaUrl)) === realpathSync(argv1)
  } catch {
    return false
  }
}
