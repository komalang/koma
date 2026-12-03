/** The pinned PDF data files have licences separate from pdfjs-dist's package licence. */
import { createHash } from 'node:crypto'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

const VERSION = '6.5.438'
const SOURCE_PATH = 'vendor/fonts-liberation_1.07.4.orig.tar.gz'
const SOURCE_HASH = 'ad98b7498dc2992f7f0868f79b65ce4a720a3acdb63ab3f1f1cb6881117a5406'
const SOURCE_URL =
  'https://deb.debian.org/debian/pool/main/f/fonts-liberation/fonts-liberation_1.07.4.orig.tar.gz'
const PROVENANCE =
  'https://raw.githubusercontent.com/mozilla/pdf.js/v6.5.438/external/standard_fonts/README.md'
const SOURCE_DESTINATION = 'sources/fonts-liberation_1.07.4.orig.tar.gz'
const FONT_HASHES = {
  'LiberationSans-Bold.ttf': '361c61b82d575c5c35fd9157fda8b0194bcfcd0d88ea8521a4fb5dd53d33dddc',
  'LiberationSans-BoldItalic.ttf':
    'a224075ac17495ad0a3af3bc0a419ac0704a8b3fd1095456201fb9b095fc281d',
  'LiberationSans-Italic.ttf': '832b4406dbef23628800d3aaad21048534ac84d7e3ad955be83b8172ed8ef512',
  'LiberationSans-Regular.ttf': 'f8ace1f892b2bd9dc1792ba7f097fa7588f84fed48321480e04de5390828221f',
}
const LICENCE_HASHES = {
  'standard_fonts/LICENSE_FOXIT':
    'b578cdd2345840ada550bd12519533812320d5f1d21cf4c1c7e1b1b0a31c98b7',
  'standard_fonts/LICENSE_LIBERATION':
    'd2c4d5b3e115a519cb58eb691aa64538397e2611f9ebe801392cf9667997e7dc',
  'cmaps/LICENSE': 'aa92ab5a472974865a96fd4a4e9c13bb41bf6fe1b309cb6b8da48bc9e19839a2',
  'wasm/LICENSE_JBIG2': '9e66b7f1b934a28b37f3bc4dac97915de1674271e79a0a88182a18ed9731b4d1',
  'wasm/LICENSE_OPENJPEG': 'a6af136f3e15038a666b61f376612a07d9a4e48cb7c01adbf3e33b3f14ab49b6',
  'wasm/LICENSE_PDFJS_JBIG2': 'aad3cce09842e00e9e11ad5e8fef8cc02fbc3a3768fe2f007443b9cee37aaee5',
  'wasm/LICENSE_PDFJS_OPENJPEG': '717fc62da03292dbb4dd0c8280bd4ce7bb8550dcf31d772bc93455fb50313425',
  'wasm/LICENSE_PDFJS_QCMS': '508a77d2e7b51d98adeed32648ad124b7b30241a8e70b2e72c99f92d8e5874d1',
  'wasm/LICENSE_QCMS': '36d847ae882f6574ebc72f56a4f354e4f104fde4a584373496482e97d52d31bc',
}
const GROUPS = [
  {
    name: 'Liberation Sans 1.07.4',
    directory: 'standard_fonts',
    pattern: /^LiberationSans-.*\.ttf$/,
    licence: 'GPL-2.0-only with Liberation font exception',
    licences: ['standard_fonts/LICENSE_LIBERATION'],
  },
  {
    name: 'PDFium / Foxit standard fonts',
    directory: 'standard_fonts',
    pattern: /^Foxit.*\.pfb$/,
    licence: 'BSD-3-Clause',
    licences: ['standard_fonts/LICENSE_FOXIT'],
  },
  {
    name: 'Adobe CMaps',
    directory: 'cmaps',
    pattern: /\.bcmap$/,
    licence: 'BSD-3-Clause',
    licences: ['cmaps/LICENSE'],
  },
  {
    name: 'OpenJPEG and PDF.js adapter',
    directory: 'wasm',
    pattern: /^openjpeg\.wasm$/,
    licence: 'BSD-2-Clause',
    licences: ['wasm/LICENSE_OPENJPEG', 'wasm/LICENSE_PDFJS_OPENJPEG'],
  },
  {
    name: 'JBIG2 and PDF.js adapter',
    directory: 'wasm',
    pattern: /^jbig2\.wasm$/,
    licence: 'BSD-3-Clause AND Apache-2.0',
    licences: ['wasm/LICENSE_JBIG2', 'wasm/LICENSE_PDFJS_JBIG2'],
  },
  {
    name: 'QCMS and PDF.js adapter',
    directory: 'wasm',
    pattern: /^qcms_bg\.wasm$/,
    licence: 'MIT',
    licences: ['wasm/LICENSE_QCMS', 'wasm/LICENSE_PDFJS_QCMS'],
  },
]
const hash = (bytes) => createHash('sha256').update(bytes).digest('hex')

/** The font exception does not replace corresponding-source obligations for font binaries. */
export function pdfAssetInventory(root = process.cwd()) {
  const packageRoot = join(root, 'node_modules/pdfjs-dist')
  const manifest = JSON.parse(readFileSync(join(packageRoot, 'package.json'), 'utf8'))
  if (manifest.version !== VERSION)
    throw new Error('PDF asset licences require review for this pdfjs-dist version')
  const source = readFileSync(join(root, SOURCE_PATH))
  if (hash(source) !== SOURCE_HASH)
    throw new Error('Liberation 1.07.4 corresponding-source archive is missing or changed')
  const groups = GROUPS.map((group) => {
    const assets = readdirSync(join(packageRoot, group.directory))
      .filter((name) => group.pattern.test(name))
      .sort()
      .map((name) => {
        const path = `${group.directory}/${name}`,
          bytes = readFileSync(join(packageRoot, path)),
          sha256 = hash(bytes)
        if (
          group.directory === 'standard_fonts' &&
          name.startsWith('LiberationSans-') &&
          FONT_HASHES[name] !== sha256
        )
          throw new Error(`Unreviewed Liberation font binary: ${name}`)
        return { path, sha256, bytes: bytes.byteLength }
      })
    if (!assets.length) throw new Error(`Missing PDF asset group: ${group.name}`)
    const licences = group.licences.map((path) => {
      const text = readFileSync(join(packageRoot, path), 'utf8')
      if (hash(text) !== LICENCE_HASHES[path]) throw new Error(`PDF asset licence changed: ${path}`)
      return { path, sha256: hash(text), text }
    })
    return { name: group.name, licence: group.licence, assets, licences }
  })
  const sans = groups[0].assets
  if (sans.length !== Object.keys(FONT_HASHES).length)
    throw new Error('Liberation font inventory changed')
  const inventory = {
    format: 1,
    pdfjsVersion: VERSION,
    correspondingSource: {
      path: SOURCE_DESTINATION,
      sha256: SOURCE_HASH,
      bytes: source.byteLength,
      upstream: SOURCE_URL,
      provenance: PROVENANCE,
    },
    excluded: [
      'wasm/quickjs-eval.wasm: scripting sandbox is not imported by the PDF figure decoder',
    ],
    groups: groups.map((group) => ({
      ...group,
      licences: group.licences.map(({ text: _text, ...licence }) => licence),
    })),
  }
  const notices = [
    'PDF.js data assets (separate from the pdfjs-dist JavaScript package licence)',
    `Package: pdfjs-dist ${VERSION}`,
    'Liberation Sans 1.07.4 is GPLv2 with the Liberation font exception, not OFL.',
    'The document-embedding exception protects documents; font binaries retain their redistribution obligations.',
    'The unmodified fonts are separate aggregated assets; this does not relicense the application under the GPL.',
    `Complete corresponding source, including SFD files, build scripts and licences: ${SOURCE_DESTINATION}`,
    `Corresponding-source SHA-256: ${SOURCE_HASH}`,
    `Source provenance: ${SOURCE_URL}`,
    `Unmodified upstream font version: ${PROVENANCE}`,
    '',
    ...groups.flatMap((group) => [
      '-'.repeat(72),
      group.name,
      `Licence: ${group.licence}`,
      ...group.assets.map((asset) => `Asset: pdfjs-dist/${asset.path}`),
      '',
      ...group.licences.flatMap((licence) => [
        `Licence file: pdfjs-dist/${licence.path}`,
        '',
        licence.text.trim(),
        '',
      ]),
    ]),
  ].join('\n')
  return {
    inventory,
    notices,
    files: [
      { fileName: SOURCE_DESTINATION, source },
      { fileName: 'pdf-asset-inventory.json', source: `${JSON.stringify(inventory, null, 2)}\n` },
    ],
  }
}
