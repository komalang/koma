// Fails when a tracked file holds something that must not reach a public
// repository: a machine's home path, a task-tracker link, or a personal email
// address. Secrets proper are secretlint's job; this covers the context that
// is not secret but is not the product either.
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { inflateSync } from 'node:zlib'
import { editorFontAssets } from './editor-font-assets.mjs'
import { TEXT_FONT_ROLES, textFontAssets } from './text-font-assets.mjs'

const self = 'scripts/check-public.mjs'
/**
 * Files that are not our words: the lockfile, and the bundled packages'
 * licences, KomaDocs' and koma's, whose copyright lines (with their authors'
 * addresses) must travel unchanged (scripts/notices.mjs).
 */
const NOT_OURS = new Set([
  'package-lock.json',
  'sites/komadocs/public/notices.txt',
  'packages/koma/notices.txt',
])

const patterns = [
  { name: 'home directory path', re: /(?:\/Users|\/home)\/[A-Za-z0-9._-]+/ },
  { name: 'task tracker link', re: /linear\.app\// },
  {
    name: 'email address',
    re: /[A-Za-z0-9._%+-]+@(?!example\.(?:com|org|net)\b|users\.noreply\.github\.com\b|anthropic\.com\b)[A-Za-z0-9.-]+\.[A-Za-z]{2,}/,
  },
]

const files = execFileSync(
  'git',
  ['ls-files', '-z', '--cached', '--others', '--exclude-standard'],
  {
    encoding: 'utf8',
  },
)
  .split('\0')
  .filter((file) => file && file !== self && !NOT_OURS.has(file))

// WOFF2 is compressed binary, not prose. Only the exact reviewed inventory is
// excluded after validating its hashes, provenance, limits and separate notices.
// Metadata/license text and every other unrecognized file still pass through below.
// A repository checks the faces it tracks: KomaDocs every text role and the editor's fonts,
// the language's own repository the sans and mono roles alone (PUBLIC_FONT_ROLES). Each face
// it tracks is still checked byte for byte; any other WOFF2 is read as text below.
const trackedRoles = TEXT_FONT_ROLES.filter((role) =>
  files.some((file) => file.startsWith(`public/fonts/cjk/${role}-`)),
)
const tracksEditorFonts = files.some((file) => file.startsWith('public/fonts/editor/'))
const reviewedFontBinaries = new Set(
  [
    ...(trackedRoles.length ? textFontAssets(process.cwd(), trackedRoles).files : [])
      .filter((file) => file.fileName.endsWith('.woff2'))
      .map((file) => file.fileName),
    ...(tracksEditorFonts ? editorFontAssets(process.cwd()).files : []),
  ].map((file) => `public/${file}`),
)

const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])

/**
 * A PNG's only prose is its text chunks (tEXt, zTXt, iTXt); its pixels are compressed bytes
 * that can spell an address by chance. A file that is not a well-formed PNG is read whole.
 */
function pngText(bytes) {
  if (!bytes.subarray(0, 8).equals(PNG_SIGNATURE)) return bytes.toString('utf8')
  const texts = []
  let at = 8
  while (at + 12 <= bytes.length) {
    const length = bytes.readUInt32BE(at)
    const type = bytes.toString('latin1', at + 4, at + 8)
    const end = at + 12 + length
    if (end > bytes.length) return bytes.toString('utf8')
    const data = bytes.subarray(at + 8, at + 8 + length)
    if (type === 'tEXt') texts.push(data.toString('latin1'))
    else if (type === 'zTXt') {
      const keyword = data.indexOf(0)
      texts.push(
        data.toString('latin1', 0, keyword),
        inflateSync(data.subarray(keyword + 2)).toString('latin1'),
      )
    } else if (type === 'iTXt') {
      const keyword = data.indexOf(0)
      const compressed = data[keyword + 1] === 1
      const language = data.indexOf(0, keyword + 3)
      const translated = data.indexOf(0, language + 1)
      const body = data.subarray(translated + 1)
      texts.push(
        data.toString('utf8', 0, translated),
        (compressed ? inflateSync(body) : body).toString('utf8'),
      )
    }
    if (type === 'IEND') break
    at = end
  }
  return texts.join('\n')
}

const PRIVATE_PATHS = /^(?:\.codex-attachments|\.claude|\.codex)\//

const findings = []
for (const file of files) {
  if (PRIVATE_PATHS.test(file)) {
    findings.push(`${file}: local agent scratch path must not be tracked`)
    continue
  }
  if (reviewedFontBinaries.has(file)) continue
  let text
  try {
    text = file.toLowerCase().endsWith('.png')
      ? pngText(readFileSync(file))
      : readFileSync(file, 'utf8')
  } catch {
    continue
  }
  text.split('\n').forEach((line, index) => {
    for (const { name, re } of patterns) {
      if (re.test(line)) findings.push(`${file}:${index + 1}: ${name}`)
    }
  })
}

if (findings.length > 0) {
  console.error('Content that must not be published:')
  for (const finding of findings) console.error(`  ${finding}`)
  process.exit(1)
}
