/**
 * The fictional deck and folder theme the headless browser theme tests export, and koma run
 * against their test server. Not a test file itself: vitest and the dev server are not imported,
 * so the layer rules hold; each test file starts its own server.
 */
import { existsSync, readFileSync } from 'node:fs'
import { mkdir, mkdtemp, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { exportInBrowser } from './browser'
import { type Env, run } from './koma'

// In the standard form, so `koma check` speaks only of the layout these tests are about.
export const source =
  '===\ntitle: Sample\ntheme: ./theme/theme.koma\n===\n\n+++\n\n---\nlayout: pair\n---\n\n[title: Sample]\n[lab-one slot=lab-one:\n  A custom slot\n]\n'
export const themeSource =
  // In the standard form too (FMT-009 puts `slot` after the place and size).
  '===\ntitle: Sample theme\ntags: {lab-one: {extends: box}}\ncss: |\n  page { color: #123456; }\n===\n\n+++\n\n---\nlayout: pair\n---\n\n[title x=5% y=5% w=90% h=10%:\n  Example title\n]\n[lab-one x=5% y=25% w=40% h=60% slot=lab-one:\n  Example body\n]\n'

/** A fresh temporary folder holding `talk.koma` and its theme folder with a picture. */
export async function themeFolder() {
  const root = await mkdtemp(join(tmpdir(), 'koma-browser-theme-'))
  const file = join(root, 'talk.koma')
  await writeFile(file, source)
  await mkdir(join(root, 'theme'))
  await writeFile(join(root, 'theme/theme.koma'), themeSource)
  await writeFile(
    join(root, 'theme/paper.svg'),
    '<svg xmlns="http://www.w3.org/2000/svg" width="1" height="1"><path fill="white" d="M0 0h1v1H0z"/></svg>',
  )
  return { root, file }
}

/** Runs koma with `args`, exporting through the test server at `origin`; nothing is written. */
export async function cliAt(origin: string, args: string[]) {
  let output = ''
  const written: Uint8Array[] = []
  const env: Env = {
    read: (path) => readFileSync(path),
    exists: existsSync,
    write: (_path, bytes) => {
      written.push(bytes)
    },
    makeFolder: () => {},
    stdout: (text) => {
      output += text
    },
    stderr: () => {},
    exportDeck: (job) => exportInBrowser(job, { url: origin }),
  }
  const code = await run(args, env)
  return { code, output: JSON.parse(output), written }
}
