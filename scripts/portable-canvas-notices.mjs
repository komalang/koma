/** Canonical notices for one reviewed optional native-package family, independent of host OS. */
import { createHash } from 'node:crypto'

const PARENT = '@napi-rs/canvas'
const VERSION = '1.1.0'
const LICENCE_HASH = 'abab5831a5e3b4c07e985237d2028dc19b6a91b9f53a94b46c8c2651c883173b'
const VARIANTS = [
  'android-arm64',
  'darwin-arm64',
  'darwin-x64',
  'linux-arm-gnueabihf',
  'linux-arm64-gnu',
  'linux-arm64-musl',
  'linux-riscv64-gnu',
  'linux-x64-gnu',
  'linux-x64-musl',
  'win32-arm64-msvc',
  'win32-x64-msvc',
]
  .map((variant) => `${PARENT}-${variant}`)
  .sort()

/** Keep every lockfile variant and the full shared project licence; reject unreviewed differences. */
export function portableCanvasNotices(packages, parentManifest, lockPackages) {
  const parent = packages.get(`${PARENT}@${VERSION}`)
  const declared = Object.keys(parentManifest.optionalDependencies ?? {}).sort()
  if (
    !parent ||
    parentManifest.name !== PARENT ||
    parentManifest.version !== VERSION ||
    parent.licence !== 'MIT' ||
    JSON.stringify(declared) !== JSON.stringify(VARIANTS)
  )
    throw new Error('Canvas optional variants require a notice review')
  const lockedParent = lockPackages[`node_modules/${PARENT}`]
  const lockedVariants = Object.keys(lockPackages)
    .filter((path) => path.startsWith(`node_modules/${PARENT}-`))
    .sort()
  if (
    lockedParent?.version !== VERSION ||
    lockedParent.license !== 'MIT' ||
    JSON.stringify(Object.keys(lockedParent.optionalDependencies ?? {}).sort()) !==
      JSON.stringify(VARIANTS) ||
    VARIANTS.some((name) => lockedParent.optionalDependencies[name] !== VERSION) ||
    JSON.stringify(lockedVariants) !==
      JSON.stringify(VARIANTS.map((name) => `node_modules/${name}`))
  )
    throw new Error('Canvas parent lock and exact variant set require a notice review')
  if (createHash('sha256').update(parent.text).digest('hex') !== LICENCE_HASH)
    throw new Error('Canvas shared licence text changed; review every optional variant')
  for (const pkg of packages.values()) {
    if (!pkg.name.startsWith(`${PARENT}-`)) continue
    if (!VARIANTS.includes(pkg.name) || pkg.version !== VERSION || pkg.licence !== 'MIT')
      throw new Error(`Unreviewed installed canvas variant: ${pkg.name}`)
    if ([pkg.text, ...(pkg.licenceTexts ?? [])].some((text) => text && text !== parent.text))
      throw new Error(
        `Distinct canvas variant licence requires preservation and review: ${pkg.name}`,
      )
  }
  const result = new Map(packages)
  for (const name of VARIANTS) result.delete(`${name}@${VERSION}`)
  for (const name of VARIANTS) {
    const locked = lockPackages[`node_modules/${name}`]
    if (
      parentManifest.optionalDependencies[name] !== VERSION ||
      locked?.version !== VERSION ||
      locked.license !== 'MIT' ||
      locked.optional !== true
    )
      throw new Error(`Canvas variant lock metadata requires review: ${name}`)
    result.set(`${name}@${VERSION}`, {
      name,
      version: VERSION,
      licence: 'MIT',
      text: parent.text,
      at: `node_modules/${name}`,
      note: `Optional native variant declared by ${PARENT} ${VERSION} and package-lock.json. All reviewed platforms are listed; the shared project licence follows.`,
    })
  }
  return result
}
