/**
 * The browser `koma export` draws with (CLI-012): one already on the computer, never one it
 * downloads. `--browser <path>` names it; otherwise KOMA_CHROMIUM_EXECUTABLE_PATH, then the
 * usual places Chrome, Chromium and Edge are installed on this system.
 */
import { join } from 'node:path'

/** Where Chrome, Chromium and Edge are usually installed, per system, most common first. */
export function browserCandidates(
  platform: NodeJS.Platform = process.platform,
  env: NodeJS.ProcessEnv = process.env,
): string[] {
  if (platform === 'darwin')
    return [
      '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
      '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
      '/Applications/Chromium.app/Contents/MacOS/Chromium',
    ]
  if (platform === 'win32') {
    const roots = [env.PROGRAMFILES, env['PROGRAMFILES(X86)'], env.LOCALAPPDATA].filter(
      (root): root is string => Boolean(root),
    )
    return roots.flatMap((root) => [
      join(root, 'Google', 'Chrome', 'Application', 'chrome.exe'),
      join(root, 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
    ])
  }
  return [
    '/usr/bin/google-chrome',
    '/usr/bin/google-chrome-stable',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
    '/usr/bin/microsoft-edge',
    '/usr/bin/microsoft-edge-stable',
    '/snap/bin/chromium',
  ]
}

/** What to do when no browser is found, said where the command failed. */
export const BROWSER_MISSING =
  'koma needs Google Chrome, Chromium or Microsoft Edge on this computer to draw, and none was found. Install one (https://www.google.com/chrome/ or https://www.microsoft.com/edge), or name it with --browser <path>.'

/** An error the command line reports as no browser (exit 2), not as an internal failure. */
export class BrowserMissing extends Error {
  readonly code = 'no-browser'
  constructor(message = BROWSER_MISSING) {
    super(message)
  }
}

/**
 * The browser to draw with: the one named, else the environment's, else the first installed.
 * A named or configured path that is not there is an error, not a reason to look elsewhere.
 */
export function findBrowser(
  exists: (path: string) => boolean,
  named?: string,
  env: NodeJS.ProcessEnv = process.env,
  platform: NodeJS.Platform = process.platform,
): string {
  if (named) {
    if (!exists(named)) throw new BrowserMissing(`koma export: no browser at ${named}`)
    return named
  }
  const configured = env.KOMA_CHROMIUM_EXECUTABLE_PATH
  if (configured) {
    if (!exists(configured))
      throw new BrowserMissing(
        `koma export: KOMA_CHROMIUM_EXECUTABLE_PATH names ${configured}, which is not there`,
      )
    return configured
  }
  const found = browserCandidates(platform, env).find((path) => exists(path))
  if (!found) throw new BrowserMissing()
  return found
}
