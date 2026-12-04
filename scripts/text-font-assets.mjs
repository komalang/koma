/** Reviewed local body fonts; normal builds require no font download or Python. */
import { createHash } from 'node:crypto'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

/** Every text font role, as KomaDocs carries them. */
export const TEXT_FONT_ROLES = ['sans', 'serif', 'mono']

/**
 * The text fonts `koma` carries (public/fonts/cjk, by role). The serif face stays with KomaDocs
 * until a built-in theme or the default rendering uses it.
 */
export const PUBLIC_FONT_ROLES = ['sans', 'mono']

/**
 * The reviewed text fonts of `roles`, checked byte for byte, with their notice. The manifest and
 * the runtime inventory always describe every role; the fonts folder holds exactly the faces of
 * `roles`, so a distribution of fewer roles (the `@komalang/koma` package, the language's own
 * repository) carries and credits only those.
 */
export function textFontAssets(root, roles = TEXT_FONT_ROLES) {
  const directory = join(root, 'public/fonts/cjk')
  const manifestText = readFileSync(join(directory, 'manifest.json'), 'utf8')
  const manifest = JSON.parse(manifestText)
  const families = {
    sans: 'Noto Sans CJK JP',
    serif: 'Noto Serif CJK JP',
    mono: 'Noto Sans Mono CJK JP',
  }
  // Sans has a Medium face; serif and mono Regular and Bold (TEXT_FONT_WEIGHTS, THM-015).
  const weights = { sans: [400, 500, 700], serif: [400, 700], mono: [400, 700] }
  const expected = Object.keys(families).flatMap((role) =>
    weights[role].map((weight) => `${role}-${weight}`),
  )
  if (
    manifest.license !== 'OFL-1.1' ||
    manifest.fonts.length !== expected.length ||
    new Set(manifest.fonts.map((f) => f.id)).size !== expected.length
  )
    throw new Error('Unexpected text font inventory')
  const runtime = JSON.parse(
    readFileSync(join(root, 'packages/koma/src/render/text/text-font-assets.json'), 'utf8'),
  )
  if (Object.keys(runtime).length !== expected.length)
    throw new Error('Unexpected runtime text font inventory')
  if (!roles.length || roles.some((role) => !TEXT_FONT_ROLES.includes(role)))
    throw new Error(`Unknown text font roles: ${roles.join(', ')}`)
  const carried = manifest.fonts.filter((font) => roles.includes(font.role))
  const wanted = expected.filter((id) => roles.includes(id.replace(/-\d+$/, '')))
  const files = carried.map((font) => {
    if (
      !expected.includes(font.id) ||
      font.family !== families[font.role] ||
      font.id !== `${font.role}-${font.weight}` ||
      font.file !== `fonts/cjk/${font.id}.woff2` ||
      font.fsType !== 0 ||
      font.cmapGlyphs < 12000
    )
      throw new Error(`Unreviewed text font: ${font.id}`)
    if (
      !font.source.url.startsWith(
        `https://raw.githubusercontent.com/notofonts/noto-cjk/${manifest.sourceCommit}/`,
      ) ||
      !font.copyright ||
      !/^[a-f0-9]{64}$/.test(font.source.sha256)
    )
      throw new Error(`Missing font provenance: ${font.id}`)
    if (runtime[font.id]?.bytes !== font.bytes || runtime[font.id]?.sha256 !== font.sha256)
      throw new Error(`Runtime text font identity differs: ${font.id}`)
    const source = readFileSync(join(root, 'public', font.file))
    if (
      source.toString('ascii', 0, 4) !== 'wOF2' ||
      source.length !== font.bytes ||
      source.length > 8 * 1024 * 1024 ||
      createHash('sha256').update(source).digest('hex') !== font.sha256
    )
      throw new Error(`Text font bytes changed: ${font.id}`)
    return { fileName: font.file, source }
  })
  const license = readFileSync(join(directory, 'OFL.txt'), 'utf8')
  if (
    !license.includes('SIL OPEN FONT LICENSE Version 1.1') ||
    !license.includes('PERMISSION & CONDITIONS')
  )
    throw new Error('Missing text font license')
  const embedded = JSON.parse(
    readFileSync(join(root, 'packages/koma/src/render/text/text-font-license.json'), 'utf8'),
  )
  if (
    embedded.license !== license ||
    manifest.fonts.some((font) => !embedded.copyright.includes(font.copyright))
  )
    throw new Error('Embedded text font license differs from distributed assets')
  const notices = [
    'Noto CJK local text fonts (OFL-1.1)',
    ...new Set(carried.map((f) => f.copyright)),
    `Source: https://github.com/notofonts/noto-cjk/tree/${manifest.sourceCommit}`,
    manifest.conversion.note,
    'Converted/subset for Koma; no Reserved Font Name is declared in the supplied copyright/license.',
    '',
    license,
  ].join('\n')
  // The folder holds every face of `roles` and only reviewed faces; with every role, exactly
  // the inventory. A narrower build (koma's) may sit beside the faces KomaDocs alone carries.
  const actual = readdirSync(directory).filter((file) => file.endsWith('.woff2'))
  const reviewed = new Set(expected.map((id) => `${id}.woff2`))
  if (
    actual.some((file) => !reviewed.has(file)) ||
    wanted.some((id) => !actual.includes(`${id}.woff2`))
  )
    throw new Error('Unexpected text font files')
  files.push(
    { fileName: 'fonts/cjk/manifest.json', source: manifestText },
    { fileName: 'fonts/cjk/OFL.txt', source: license },
    { fileName: 'fonts/cjk/NOTICE.txt', source: notices },
  )
  return {
    files,
    notices,
    bytes: files.slice(0, wanted.length).reduce((sum, f) => sum + f.source.length, 0),
  }
}
