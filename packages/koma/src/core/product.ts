/**
 * The app's name as people see it (I18N-006, BRD-001): KomaDocs. The language it reads and
 * writes keeps its own name, Koma (docs/adr/language-boundary.md). Renaming the app starts here.
 */
export const PRODUCT_NAME = 'KomaDocs'

/**
 * The hosted app, at the root of its own origin, which owns the GitHub sign-in session
 * (AUTH-004, docs/adr/web-domains.md). Kept equal to `APP_ORIGIN` by its test.
 */
export const HOSTED_APP_URL = 'https://komadocs.app/'

/**
 * The help on the product site, in English and Japanese (CMD-007, SITE-005). The app no longer
 * shares an origin with the site, so every app, hosted or local, links to it by its address.
 */
export const helpUrl = (language: string) =>
  language === 'ja' ? 'https://komadocs.com/ja/help/' : 'https://komadocs.com/help/'
