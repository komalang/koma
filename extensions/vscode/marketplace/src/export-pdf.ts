/**
 * PDF export prints the Webview's print HTML with a browser already on the computer (CLI-012):
 * Chrome, Chromium or Edge, found as `koma export` finds it, run headless, offline, with a
 * throwaway profile. Nothing is downloaded.
 */
import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { BrowserMissing, findBrowser } from '@language/cli/find-browser'

export { BrowserMissing }

/** What to tell someone who has no browser to print with, and how to fix it. */
export const BROWSER_MISSING_ADVICE =
  'PDF export needs Google Chrome, Chromium or Microsoft Edge on this computer, and none was found. Install one, or set KOMA_CHROMIUM_EXECUTABLE_PATH to its executable and restart VS Code. HTML and PowerPoint export work without a browser.'

/** The browser to print with: KOMA_CHROMIUM_EXECUTABLE_PATH, else the usual install places. */
export const pdfBrowser = (env: NodeJS.ProcessEnv = process.env): string =>
  findBrowser(existsSync, undefined, env)

/** Headless print of one local file to `output`, with no network and no user profile. */
export function pdfArgs(input: string, output: string, profile: string): string[] {
  return [
    '--headless',
    '--disable-gpu',
    '--disable-extensions',
    '--disable-background-networking',
    '--disable-component-update',
    '--disable-sync',
    '--no-first-run',
    '--no-default-browser-check',
    '--hide-scrollbars',
    '--mute-audio',
    '--host-resolver-rules=MAP * ~NOTFOUND',
    `--user-data-dir=${profile}`,
    '--no-pdf-header-footer',
    '--virtual-time-budget=10000',
    `--print-to-pdf=${output}`,
    pathToFileURL(input).href,
  ]
}

function run(command: string, args: string[], timeout: number): Promise<void> {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { stdio: ['ignore', 'ignore', 'pipe'], windowsHide: true })
    let stderr = ''
    child.stderr?.on('data', (chunk: Buffer) => {
      stderr = (stderr + chunk.toString()).slice(-2000)
    })
    const timer = setTimeout(() => {
      child.kill()
      reject(Error('The browser took too long to print the PDF.'))
    }, timeout)
    child.on('error', (error) => {
      clearTimeout(timer)
      reject(error)
    })
    child.on('exit', (code) => {
      clearTimeout(timer)
      if (code === 0) resolve()
      else reject(Error(`The browser stopped with code ${code}. ${stderr.trim()}`.trim()))
    })
  })
}

/** The PDF bytes the browser prints from `html`. */
export async function printPdf(browser: string, html: string, timeout = 120_000): Promise<Buffer> {
  const folder = await mkdtemp(join(tmpdir(), 'koma-pdf-'))
  try {
    const input = join(folder, 'deck.html')
    const output = join(folder, 'deck.pdf')
    await writeFile(input, html, 'utf8')
    await run(browser, pdfArgs(input, output, join(folder, 'profile')), timeout)
    const bytes = await readFile(output).catch(() => undefined)
    if (!bytes || bytes.subarray(0, 5).toString('latin1') !== '%PDF-')
      throw Error('The browser did not write a PDF.')
    return bytes
  } finally {
    await rm(folder, { recursive: true, force: true }).catch(() => {})
  }
}
