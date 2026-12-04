import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, expect, it } from 'vitest'
import { pdfAssetInventory } from '../../../../../../scripts/pdf-asset-licenses.mjs'

const roots: string[] = []
afterEach(() => {
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true })
})
function fixture() {
  const root = mkdtempSync(join(tmpdir(), 'koma-pdf-licences-'))
  roots.push(root)
  for (const path of ['standard_fonts', 'cmaps', 'wasm', 'package.json'])
    cpSync(`node_modules/pdfjs-dist/${path}`, join(root, 'node_modules/pdfjs-dist', path), {
      recursive: true,
    })
  cpSync('vendor', join(root, 'vendor'), { recursive: true })
  return root
}

it('SITE-008: PDF asset notices retain complete licences and identify actual corresponding source', () => {
  const result = pdfAssetInventory()
  expect(result.inventory.groups.flatMap((group) => group.assets)).toHaveLength(185)
  for (const group of result.inventory.groups)
    for (const licence of group.licences) {
      expect(result.notices).toContain(
        readFileSync(`node_modules/pdfjs-dist/${licence.path}`, 'utf8').trim(),
      )
    }
  expect(result.notices).toContain('GPLv2 with the Liberation font exception, not OFL')
  const source = result.files.find(
    (file) => file.fileName === result.inventory.correspondingSource.path,
  )?.source
  // Compare every archive byte natively instead of expanding millions of bytes for deep equality.
  expect(Buffer.isBuffer(source)).toBe(true)
  if (!Buffer.isBuffer(source)) throw new Error('Missing binary corresponding-source archive')
  expect(source.equals(readFileSync('vendor/fonts-liberation_1.07.4.orig.tar.gz'))).toBe(true)
})
it('SITE-008: missing asset licence prevents bundling', () => {
  const root = fixture()
  rmSync(join(root, 'node_modules/pdfjs-dist/standard_fonts/LICENSE_FOXIT'))
  expect(() => pdfAssetInventory(root)).toThrow()
})
it('SITE-008: a changed font binary requires explicit review', () => {
  const root = fixture()
  writeFileSync(
    join(root, 'node_modules/pdfjs-dist/standard_fonts/LiberationSans-Regular.ttf'),
    'changed',
  )
  expect(() => pdfAssetInventory(root)).toThrow('Unreviewed Liberation font binary')
})
it('SITE-008: a missing corresponding-source archive cannot pass with notices alone', () => {
  const root = fixture()
  writeFileSync(join(root, 'vendor/fonts-liberation_1.07.4.orig.tar.gz'), 'changed')
  expect(() => pdfAssetInventory(root)).toThrow(
    'corresponding-source archive is missing or changed',
  )
})
it('SITE-008: upgrading PDF.js requires another asset licence review', () => {
  const root = fixture()
  writeFileSync(
    join(root, 'node_modules/pdfjs-dist/package.json'),
    JSON.stringify({ version: '6.5.439' }),
  )
  expect(() => pdfAssetInventory(root)).toThrow('licences require review')
})
