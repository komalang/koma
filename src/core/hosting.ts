/**
 * Where KomaDocs and Koma are served on the web (docs/adr/web-domains.md): four origins, so a
 * page on one never shares storage, cookies or a service worker with another. This module holds
 * the redirects each static site answers with; the Cloudflare configurations live in `hosting/`.
 * It imports nothing, so `scripts/cloudflare-hosting.mjs` can read it with Node alone.
 */

/** The product site: landing page, download, help, privacy and security (SITE-001). */
export const PRODUCT_SITE_ORIGIN = 'https://komadocs.com'

/** The hosted Web App, at the root of its own origin (AUTH-004, SITE-012). */
export const APP_ORIGIN = 'https://komadocs.app'

/** The language site: specification, guide, samples and playground. */
export const LANGUAGE_SITE_ORIGIN = 'https://komalang.org'

/**
 * Reserved for shared decks (0.2 or later): untrusted pages stay off the app's origin, so they
 * can never read its drafts, its GitHub session or its service worker's cache.
 */
export const SHARE_ORIGIN = 'https://share.komadocs.com'

/** One redirect: a path, or a prefix ending in `/*`, to an address, with its status. */
export interface Redirect {
  readonly from: string
  readonly to: string
  readonly status: 301 | 302
}

/** The product site's: the app moved from `/app/` to its own origin, keeping the rest of the path. */
export const PRODUCT_SITE_REDIRECTS: readonly Redirect[] = [
  { from: '/app', to: `${APP_ORIGIN}/`, status: 301 },
  { from: '/app/*', to: `${APP_ORIGIN}/:splat`, status: 301 },
]

/** The language site's: the old reference pages moved into the specification, in both languages. */
export const LANGUAGE_SITE_REDIRECTS: readonly Redirect[] = ['', '/ja'].flatMap((lang) =>
  [
    ['reference/language', 'spec/'],
    ['reference/semantics', 'spec/semantics/'],
  ].flatMap(([from, to]) =>
    ['', '/'].map((slash) => ({
      from: `${lang}/${from}${slash}`,
      to: `${lang}/${to}`,
      status: 301 as const,
    })),
  ),
)
