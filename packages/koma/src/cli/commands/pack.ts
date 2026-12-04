/** `koma pack`: the deck and the local files it uses collected into one .komadoc, without drawing. */
import { resolve } from 'node:path'
import { writeText } from '../../io/public/text-format'
import {
  type Env,
  Failure,
  load,
  type PackageSource,
  readBytes,
  saveBytes,
  versionOf,
} from './common'
import { draw, namedBrowser } from './draw'

/** What `--cover` asks for: the first page drawn as the package's cover (KDOC-013). */
export interface PackCover {
  cover: boolean
  browser?: string | undefined
}

/**
 * The first page drawn as a cover within its bounds (KDOC-013), or `undefined` with the reason
 * on stderr: a cover that cannot be drawn never stops the pack.
 */
async function drawCover(
  env: Env,
  file: string,
  text: string,
  packageSource: PackageSource | undefined,
  browser: string | undefined,
): Promise<Uint8Array | undefined> {
  const { komaDocPreview, PREVIEW_MAX_WIDTH } = await import('../../io/public/komadoc-preview')
  const skipped = (why: string) => {
    env.stderr(`koma pack: ${file}: no cover written (${why})\n`)
    return undefined
  }
  const named = namedBrowser(env, browser)
  try {
    const result = await draw(env, {
      file,
      text,
      to: 'png',
      pages: [1],
      width: PREVIEW_MAX_WIDTH,
      ...named,
      ...(packageSource ? { packageAssets: packageSource.assets } : {}),
    })
    if (!('pictures' in result)) return skipped('the first page was not drawn whole')
    const cover = komaDocPreview(result.pictures.find((picture) => picture.page === 1)?.png)
    return cover ?? skipped('the drawn page is not a PNG within 640 by 1280 pixels and 256 KiB')
  } catch (error) {
    return skipped((error as Error).message)
  }
}

/**
 * The deck and the local files it uses collected into one .komadoc, without drawing. A separate
 * package only, never written over without --force, and checked against the source once more
 * before it is written. A package packed again keeps its valid cover; `--cover` draws a new one
 * when a browser is there (KDOC-013).
 */
export async function pack(
  env: Env,
  file: string,
  out: string | undefined,
  force: boolean,
  json: boolean,
  packageSource?: PackageSource,
  cover: PackCover = { cover: false },
) {
  if (
    !out ||
    !/\.komadoc$/i.test(out) ||
    resolve(out) === resolve(file) ||
    env.sameFile?.(file, out)
  )
    throw new Failure('usage', 'koma pack: -o <copy.komadoc> must name a separate package')
  if (cover.browser !== undefined && !cover.cover)
    throw new Failure('usage', 'koma pack: --browser draws the cover, with --cover')
  if (env.exists(out) && !force) throw new Failure('exists', `koma pack: ${out} is there already`)
  if (!packageSource && !env.packageDeck)
    throw new Failure('internal', 'koma pack: package collection is unavailable')
  const { text, version } = packageSource ?? load(env, file)
  const preview = cover.cover
    ? ((await drawCover(env, file, text, packageSource, cover.browser)) ?? packageSource?.preview)
    : packageSource?.preview
  let data: Uint8Array
  try {
    if (packageSource) {
      if (writeText(text, packageSource.format) !== packageSource.rawSource)
        throw Error('Mixed source line endings cannot yet be reshared losslessly')
      const { shareKomaDoc } = await import('../../io/public/komadoc-share')
      data = await shareKomaDoc(
        { text, syntax: 'koma', format: packageSource.format },
        packageSource.assets,
        preview,
      )
    } else {
      const collect = env.packageDeck
      if (!collect) throw Error('Package collection is unavailable')
      data = await collect(file, text, version, preview)
    }
  } catch (error) {
    throw new Failure('incomplete', `koma pack: ${(error as Error).message}`, { digest: version })
  }
  if (versionOf(readBytes(env, file)) !== version)
    throw new Failure('digest-mismatch', 'koma pack: document changed during collection')
  if (env.exists(out) && !force) throw new Failure('exists', `koma pack: ${out} is there already`)
  saveBytes(env, out, data, !force)
  if (json) env.stdout(`${JSON.stringify({ file, digest: version, out, findings: [] })}\n`)
  return 0
}
