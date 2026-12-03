/**
 * Writing a Koma document package (KDOC-011), fetched when a package is first written rather than
 * with the app's first script: saving or sharing one is never part of drawing the first page. The
 * code is kept with the app shell (KEPT_MODULES), so a package is still written with no network.
 */
import type { writeKomaDoc as write } from './komadoc'

export const writeKomaDoc = async (...args: Parameters<typeof write>): ReturnType<typeof write> =>
  (await import('./komadoc')).writeKomaDoc(...args)
