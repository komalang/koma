import { expect, it } from 'vitest'
import { MAX_ASSET_BYTES, MAX_DOCUMENT_BYTES, MAX_SOURCE_BYTES } from './document-assets'
import type { DocumentByteFile } from './document-files'
import { validateOwnedTheme } from './theme-owned'
import { createThemeSnapshot, themeSnapshotReference, verifyThemeSnapshot } from './theme-snapshot'

const bytes = (value: string) => new TextEncoder().encode(value)
const files = (prefix = 'source/') => [
  { path: `${prefix}theme.koma`, bytes: bytes('\uFEFF::: Theme\r\n:::') },
  { path: `${prefix}fonts/example.woff2`, bytes: new Uint8Array([0, 255, 2]) },
  { path: `${prefix}paper.svg`, bytes: bytes('<svg/>') },
]

const digest = 'a'.repeat(64)
const canonicalReference = `./themes/koma-snapshot-${digest}/theme.koma`

it('SLD-014: recognizes only canonical snapshot references with an optional leading dot', () => {
  expect(themeSnapshotReference(canonicalReference)).toBe(canonicalReference)
  expect(themeSnapshotReference(canonicalReference.slice(2))).toBe(canonicalReference)
})

it('verifies a package-local snapshot without changing its content hash', async () => {
  const snapshot = await createThemeSnapshot('source/theme.koma', files())
  const reference = snapshot.reference.replace('./themes/', './assets/themes/')
  const packaged = snapshot.files.map((file) => ({ ...file, path: `assets/${file.path}` }))
  expect(themeSnapshotReference(reference)).toBe(reference)
  expect(themeSnapshotReference(reference.slice(2))).toBe(reference)
  validateOwnedTheme(packaged)
  const verified = await verifyThemeSnapshot(reference, packaged)
  expect(verified.digest).toBe(snapshot.digest)
  expect(verified.reference).toBe(reference)
  expect(verified.files).toEqual(packaged)
  packaged[0]?.bytes.fill(9)
  await expect(verifyThemeSnapshot(reference, packaged)).rejects.toThrow()
})

it.each([
  'plain',
  'paper',
  './theme.koma',
  'theme.koma',
  './themes/custom/theme.koma',
  './themes/custom',
  'themes/koma-snapshots/theme.koma',
  './examples/theme.koma',
])('SLD-014: ordinary theme references remain unclassified: %s', (reference) => {
  expect(themeSnapshotReference(reference)).toBeUndefined()
})

it.each([
  'themes/koma-snapshot',
  'themes/koma-snapshot-',
  `themes/koma-snapshot-${digest}`,
  `themes/koma-snapshot-${digest}/`,
  `themes/koma-snapshot-${'a'.repeat(63)}/theme.koma`,
  `themes/koma-snapshot-${'a'.repeat(65)}/theme.koma`,
  `themes/koma-snapshot-${'A'.repeat(64)}/theme.koma`,
  `themes/koma-snapshot-${'g'.repeat(64)}/theme.koma`,
  `${canonicalReference}/extra`,
  `${canonicalReference}?v=1`,
  `${canonicalReference}#fragment`,
  `${canonicalReference}/`,
  canonicalReference.replace('theme.koma', 'other.koma'),
  canonicalReference.replace('theme.koma', 'Theme.koma'),
  canonicalReference.replace('/theme.koma', '/nested/theme.koma'),
  canonicalReference.replace('themes/', 'Themes/'),
  canonicalReference.replace('koma-snapshot-', 'KOMA-SNAPSHOT-'),
  `./${canonicalReference}`,
  `../${canonicalReference.slice(2)}`,
  `/${canonicalReference.slice(2)}`,
  canonicalReference.replace('themes/', 'themes//'),
  canonicalReference.replace('themes/', 'themes/./'),
  canonicalReference.replace('themes/', 'themes/other/../'),
  canonicalReference.replaceAll('/', '\\'),
  canonicalReference.replace('themes', '%74hemes'),
  canonicalReference.replace('theme.koma', '%74heme.koma'),
  canonicalReference.replace('theme.koma', 'theme.koma%'),
  canonicalReference.replace('themes', '%74hemes').replace('theme.koma', 'theme.koma%'),
  ` ${canonicalReference}`,
  `${canonicalReference}\n`,
  `./assets/${canonicalReference.slice(2)}?v=1`,
  `./assets/../${canonicalReference.slice(2)}`,
  `./assets//${canonicalReference.slice(2)}`,
])('SLD-014: malformed reserved references cannot fall back to a live theme: %s', (reference) => {
  expect(() => themeSnapshotReference(reference)).toThrow('Invalid theme snapshot reference')
})

it('SLD-014: snapshots exact theme bytes independent of source directory and enumeration order', async () => {
  const original = files()
  const pending = createThemeSnapshot('./source/theme.koma', original)
  original[0]?.bytes.fill(0)
  const snapshot = await pending
  const equivalent = await createThemeSnapshot(
    'other/deep/theme.koma',
    files('other/deep/').reverse(),
  )
  expect(snapshot.digest).toMatch(/^[a-f0-9]{64}$/)
  expect(snapshot).toEqual(equivalent)
  expect(snapshot.reference).toBe(`./themes/koma-snapshot-${snapshot.digest}/theme.koma`)
  expect(snapshot.files.map((file) => file.path)).toEqual([
    `themes/koma-snapshot-${snapshot.digest}/fonts/example.woff2`,
    `themes/koma-snapshot-${snapshot.digest}/paper.svg`,
    `themes/koma-snapshot-${snapshot.digest}/theme.koma`,
  ])
  expect(snapshot.files[2]?.bytes).toEqual(files()[0]?.bytes)
  expect(await verifyThemeSnapshot(snapshot.reference, snapshot.files)).toEqual(snapshot)
  expect(await verifyThemeSnapshot(snapshot.reference.slice(2), snapshot.files)).toEqual(snapshot)
  const copied = await createThemeSnapshot('theme.koma', files(''))
  expect(copied).toEqual(snapshot)
})

it('SLD-014: keeps the versioned digest encoding stable', async () => {
  const snapshot = await createThemeSnapshot('theme.koma', [
    { path: 'theme.koma', bytes: new Uint8Array() },
  ])
  // Independently calculated SHA-256 of domain + BE count + BE path length + path + BE byte length.
  expect(snapshot.digest).toBe('5e73c67b80d6adf3528e804636ac5801810d094e1b267e2ea59f16f4bd21205d')
})

it('SLD-014: leaves source paths and bytes untouched and returns independently owned resources', async () => {
  const original = files('見本/')
  const before = original.map(({ path, bytes }) => ({ path, bytes: new Uint8Array(bytes) }))
  const snapshot = await createThemeSnapshot('./見本/theme.koma', original)
  expect(original).toEqual(before)
  for (const file of snapshot.files) file.bytes.fill(42)
  expect(original).toEqual(before)
  await expect(verifyThemeSnapshot(snapshot.reference, snapshot.files)).rejects.toThrow()
})

it('SLD-014: hashes relative resource names and every raw byte without ambiguous concatenation', async () => {
  const initial = await createThemeSnapshot('source/theme.koma', files())
  for (const changed of [
    files().map((file, i) => (i === 1 ? { ...file, path: 'source/fonts/other.woff2' } : file)),
    files().map((file, i) => (i === 1 ? { ...file, bytes: new Uint8Array([0, 255, 3]) } : file)),
    files().map((file, i) => (i === 0 ? { ...file, bytes: bytes('::: Theme\n:::') } : file)),
    files().slice(0, 2),
  ])
    expect((await createThemeSnapshot('source/theme.koma', changed)).digest).not.toBe(
      initial.digest,
    )
  const a = await createThemeSnapshot('theme.koma', [
    { path: 'theme.koma', bytes: bytes('') },
    { path: 'a', bytes: bytes('bc') },
  ])
  const b = await createThemeSnapshot('theme.koma', [
    { path: 'theme.koma', bytes: bytes('') },
    { path: 'ab', bytes: bytes('c') },
  ])
  expect(a.digest).not.toBe(b.digest)
})

it.each([
  'source',
  'source/theme.css',
  '../source/theme.koma',
  '/source/theme.koma',
  'https://example.invalid/theme.koma',
  './source//theme.koma',
  'source/./theme.koma',
  'source/theme.koma?x',
  'source/theme.koma#x',
  'source/%74heme.koma',
  'source/Theme.koma',
  'source\\theme.koma',
])('SLD-014: rejects noncanonical theme document reference %s', async (reference) => {
  await expect(createThemeSnapshot(reference, files())).rejects.toThrow()
})

it.each([
  ['source/theme.koma', 'source/theme.koma'],
  ['source/paper.svg', 'source/PAPER.svg'],
  ['source/é.svg', 'source/é.svg'],
  ['source/Fonts/a', 'source/fonts/b'],
  ['source/fonts', 'source/fonts/a'],
  ['source/../escape.svg'],
  ['source/./a'],
  ['source//a'],
  ['/source/a'],
  ['outside/a'],
  ['source/a?b'],
  ['source/a\\b'],
  ['source/CON.svg'],
  ['source/a.'],
  ['source/a/b/c/d.svg'],
  [`source/${'a'.repeat(200)}`],
  ['source/\uD800.svg'],
  ['source/\uFFFD.svg', 'source/\uD800.svg'],
])('SLD-014: rejects unsafe or colliding snapshot file trees %j', async (...paths) => {
  const input = paths.map((path) => ({ path, bytes: bytes('test') }))
  await expect(
    createThemeSnapshot('source/theme.koma', [...files().slice(0, 1), ...input]),
  ).rejects.toThrow()
})

it('SLD-014: refuses missing sources, invalid bytes and resource count/byte limits', async () => {
  await expect(createThemeSnapshot('source/theme.koma', files().slice(1))).rejects.toThrow()
  await expect(createThemeSnapshot('source/theme.koma', [])).rejects.toThrow()
  await expect(
    createThemeSnapshot('source/theme.koma', [
      { path: 'source/theme.koma', bytes: [] } as unknown as DocumentByteFile,
    ]),
  ).rejects.toThrow()
  for (const input of [
    [{ path: 'theme.koma', bytes: new Uint8Array(MAX_SOURCE_BYTES + 1) }],
    [
      { path: 'theme.koma', bytes: bytes('') },
      { path: 'font', bytes: new Uint8Array(MAX_ASSET_BYTES + 1) },
    ],
    [
      { path: 'theme.koma', bytes: bytes('') },
      ...Array.from({ length: 500 }, (_, i) => ({ path: `f${i}`, bytes: bytes('') })),
    ],
    [
      { path: 'theme.koma', bytes: bytes('x') },
      ...Array.from({ length: MAX_DOCUMENT_BYTES / MAX_ASSET_BYTES }, (_, i) => ({
        path: `f${i}`,
        bytes: new Uint8Array(MAX_ASSET_BYTES),
      })),
    ],
  ])
    await expect(createThemeSnapshot('theme.koma', input)).rejects.toThrow()
})

it('SLD-014: verifies the full reserved digest reference and refuses changes or missing assets', async () => {
  const snapshot = await createThemeSnapshot('./source/theme.koma', files())
  await expect(verifyThemeSnapshot('./source/theme.koma', files())).rejects.toThrow()
  await expect(
    verifyThemeSnapshot(
      snapshot.reference.replace(snapshot.digest, '0'.repeat(64)),
      snapshot.files,
    ),
  ).rejects.toThrow()
  await expect(verifyThemeSnapshot(snapshot.reference, snapshot.files.slice(1))).rejects.toThrow()
  const modified = snapshot.files.map((file, i) =>
    i ? file : { ...file, bytes: bytes('modified') },
  )
  await expect(verifyThemeSnapshot(snapshot.reference, modified)).rejects.toThrow()
  const extra = [
    ...snapshot.files,
    {
      path: `themes/koma-snapshot-${snapshot.digest}/extra.woff2`,
      bytes: bytes('extra'),
    },
  ]
  await expect(verifyThemeSnapshot(snapshot.reference, extra)).rejects.toThrow()
})
