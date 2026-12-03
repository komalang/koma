/**
 * Drawing with the browser on this computer, as `check --layout` and `export` do (CLI-007,
 * CLI-008, CLI-012, CLI-013). Only types come from the browser code, so nothing here loads it.
 */
import type { ExportJob, ExportResult } from '../browser'
import { BROWSER_MISSING } from '../find-browser'
import { missingTheme } from '../shipped-theme-check'
import { type Env, Failure } from './common'

/** Draws with the browser on this computer (CLI-012); a missing one is said, not an internal error. */
export async function draw(env: Env, job: ExportJob): Promise<ExportResult> {
  if (!env.exportDeck) throw new Failure('no-browser', BROWSER_MISSING)
  try {
    return await env.exportDeck(job)
  } catch (error) {
    if ((error as { code?: string }).code === 'no-browser')
      throw new Failure('no-browser', (error as Error).message)
    throw error
  }
}

/** The browser named with --browser, refused before anything is drawn when it is not there. */
export function namedBrowser(env: Env, browser: string | undefined) {
  if (browser !== undefined && !env.exists(browser))
    throw new Failure('no-browser', `koma: no browser at ${browser}`)
  return browser === undefined ? {} : { browser }
}

/** CLI-013: refuses a deck whose theme koma does not carry, with how to bring it along. */
export function refuseMissingTheme(verb: string, file: string, text: string) {
  const why = missingTheme(verb, file, text)
  if (why) throw new Failure('no-theme', why)
}
