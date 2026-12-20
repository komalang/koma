/**
 * The Content Security Policies and other security headers the app and the sites are served
 * with (NAT-006, SITE-012), written once here. `src-tauri/tauri.conf.json` holds a copy of the
 * desktop policy, because Tauri reads no code; `security-headers.test.ts` fails when it differs.
 * The komadocs.app Worker sends these headers itself, and `scripts/cloudflare-hosting.mjs`
 * writes them into the static sites' `_headers` files at build time (docs/adr/web-domains.md). The reason for every source
 * beyond `'self'` is in docs/adr/desktop-app.md.
 */

type Directives = Readonly<Record<string, readonly string[]>>

/** What every page of the app needs, wherever it is served from. */
const APP: Directives = {
  'default-src': ["'self'"],
  // pdf.js decodes JPEG 2000, JBIG2 and colour profiles with WebAssembly in its worker.
  'script-src': ["'self'", "'wasm-unsafe-eval'"],
  // Theme CSS, MathJax, Mermaid and the editors write <style> elements and style attributes.
  'style-src': ["'self'", "'unsafe-inline'"],
  // Pictures arrive as blob: URLs from files, packages and GitHub, as data: URLs inside themes,
  // and as web addresses a deck may name (`![](https://…)`).
  'img-src': ["'self'", 'blob:', 'data:', 'https:'],
  // A theme may name web fonts in @font-face; package and folder fonts are blob: URLs.
  'font-src': ["'self'", 'blob:', 'data:', 'https:'],
  // The app reads its own blob: and data: URLs back (PDF figures, exports, motion stills).
  'connect-src': ["'self'", 'blob:', 'data:'],
  // Read Aloud plays the synthesised speech from a blob: URL.
  'media-src': ["'self'", 'blob:', 'data:'],
  // The pdf.js worker and the app shell's service worker are the app's own files.
  'worker-src': ["'self'"],
  // The theme preview and the try-it preview are same-origin frames.
  'frame-src': ["'self'"],
  'object-src': ["'none'"],
  'base-uri': ["'self'"],
  'form-action': ["'self'"],
  'frame-ancestors': ["'self'"],
}

const extend = (base: Directives, more: Directives): Directives =>
  Object.fromEntries(
    [...new Set([...Object.keys(base), ...Object.keys(more)])].map((name) => [
      name,
      [...(base[name] ?? []), ...(more[name] ?? [])],
    ]),
  )

/** The policy text, directives in the order written. */
const serializeCsp = (directives: Directives): string =>
  Object.entries(directives)
    .map(([name, sources]) => [name, ...sources].join(' '))
    .join('; ')

/**
 * The product site's inline appearance script (sites/komadocs/index.html, ja/index.html,
 * download/index.html, ja/download/index.html); security-headers.test.ts recomputes it from the
 * pages. Their SoftwareApplication JSON-LD is a data block the browser never runs, so script-src
 * does not govern it and its build-filled version (%RELEASE_VERSION%) needs no hash.
 */
export const PRODUCT_SITE_SCRIPT_HASHES = ["'sha256-D3I/L3cWO03jBGJ5Q7Y4PZslfgMUepCZy3P+OoTJ1KE='"]

/**
 * The macOS app (NAT-006): its own pages on tauri://localhost and each document's local
 * session on http://127.0.0.1:<port>, which serves the same policy. Tauri's IPC posts to the
 * `ipc:` scheme (http://ipc.localhost where a custom scheme is not available). The local model,
 * speech, ChatGPT and GitHub are reached through the host, never from the page.
 */
export const DESKTOP_CSP = serializeCsp(
  extend(APP, { 'connect-src': ['ipc:', 'http://ipc.localhost'] }),
)

/**
 * The hosted app at the root of komadocs.app (SITE-012, docs/adr/web-domains.md). The page
 * reads a GitHub deck from the REST API with the token its own /github/token route hands out,
 * and a Google Drive file from the Drive API with the token /google-drive/token hands out
 * (AUTH-009). No Google script or frame runs in the app itself.
 */
export const HOSTED_CSP = serializeCsp(
  extend(APP, { 'connect-src': ['https://api.github.com', 'https://www.googleapis.com'] }),
)

/**
 * The Google Picker page at /google-drive/picker alone (AUTH-009): it loads Google's API loader
 * and shows the Picker's frames from Google, so these origins never reach the app's own policy.
 * Its script is the site's own file; nothing inline runs.
 */
export const GOOGLE_PICKER_CSP = serializeCsp({
  'default-src': ["'self'"],
  'script-src': ["'self'", 'https://apis.google.com'],
  'style-src': ["'self'"],
  'img-src': ["'self'", 'https:'],
  'connect-src': ["'self'", 'https://www.googleapis.com'],
  'frame-src': ['https://docs.google.com', 'https://accounts.google.com'],
  'object-src': ["'none'"],
  'base-uri': ["'self'"],
  'form-action': ["'none'"],
  'frame-ancestors': ["'self'"],
})

/** The product site on komadocs.com (SITE-012), with its hashed inline scripts. */
export const PRODUCT_SITE_CSP = serializeCsp(
  extend(APP, { 'script-src': PRODUCT_SITE_SCRIPT_HASHES }),
)

/**
 * The Vercel deployment until the cutover (docs/adr/web-domains.md): the product site and the
 * app at `/app/` share one origin there, so one policy carries both the GitHub API and the
 * product site's hashed scripts. Retired with `vercel.json` after the move to Cloudflare.
 */
export const VERCEL_CSP = serializeCsp(
  extend(APP, {
    'script-src': PRODUCT_SITE_SCRIPT_HASHES,
    'connect-src': ['https://api.github.com'],
  }),
)

/** The language site and its try-it embeds (SITE-012, EMB-001), which draw as the app does. */
export const LANGUAGE_SITE_CSP = serializeCsp(APP)

/**
 * Powerful features nothing uses are off; those the app uses stay with its own pages:
 * presenting full screen and on a chosen display, copying and pasting, and keeping the screen
 * awake while presenting. Web Share is left to its default (this origin only): desktop Chromium
 * does not recognise the feature name and would log an error for it.
 */
export const PERMISSIONS_POLICY = [
  ...[
    'accelerometer',
    'camera',
    'display-capture',
    'geolocation',
    'gyroscope',
    'hid',
    'magnetometer',
    'microphone',
    'midi',
    'payment',
    'serial',
    'usb',
  ].map((feature) => `${feature}=()`),
  ...[
    'clipboard-read',
    'clipboard-write',
    'fullscreen',
    'screen-wake-lock',
    'window-management',
  ].map((feature) => `${feature}=(self)`),
].join(', ')

/** The headers every hosted page is sent with, under its own policy (SITE-012). */
export const securityHeaders = (csp: string): Readonly<Record<string, string>> => ({
  'Content-Security-Policy': csp,
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Permissions-Policy': PERMISSIONS_POLICY,
})

/** Content-hashed files under `/assets/` never change under their name (SITE-012). */
export const IMMUTABLE = 'public, max-age=31536000, immutable'

/**
 * The hosted app's shell, asked for again on every load so a new release is found (SITE-012);
 * GH-006: the boot recovery a stale page loads is never a year-old copy either.
 */
const APP_SHELL_PATHS = [
  '/',
  '/index.html',
  '/sw.js',
  '/boot-recovery.js',
  '/manifest.webmanifest',
  '/app-shell.json',
]

/** The Cache-Control the hosted app sends for `path`, or none to keep the host's default. */
export function appCacheControl(path: string): string | undefined {
  if (path.startsWith('/assets/')) return IMMUTABLE
  return APP_SHELL_PATHS.includes(path) ? 'no-cache' : undefined
}
