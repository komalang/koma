/**
 * A deck's logo (LANG-025): the image and its alt text each page shows, from the deck's settings
 * and the page's own, and what is wrong with them. Not written, `none` and an alt written empty
 * are three different values: an alt is decorative only when the author writes it empty.
 */
import type { Finding, FindingCode } from '../../core'
import { type Node, node, pct, str, text, word } from '../../tree'
import { LOGO_PLACE } from '../slot-placement'

/** The logo a page shows; an `alt` of undefined was not written, so it is said, not guessed. */
export interface Logo {
  src: string
  alt: string | undefined
}

/** The lines a deck's or a page's `logo` and `logo-alt` are written on. */
export interface LogoLines {
  logo?: number
  alt?: number
}

/** What a deck's own settings say of its logo: the image and its alt, each as written. */
export interface DeckLogo {
  src: string | undefined
  alt: string | undefined
}

export const deckLogo = (deck: Node): DeckLogo => ({
  src: text(deck, 'logo'),
  alt: text(deck, 'logo-alt'),
})

/**
 * The logo `page` shows. A page's own image comes with its own alt only; a page that keeps the
 * deck's image may change just its alt. Use `logo: none` to hide it on a page.
 */
export function pageLogo(deck: DeckLogo, page: Node): Logo | undefined {
  const own = text(page, 'logo')
  if (own === 'none') return undefined
  if (own !== undefined) return { src: own, alt: text(page, 'logo-alt') }
  const shared = deck.src
  if (shared === undefined || shared === 'none') return undefined
  return { src: shared, alt: text(page, 'logo-alt') ?? deck.alt }
}

/** The logo `page` of `deck` shows. */
export const logoOf = (deck: Node, page: Node): Logo | undefined => pageLogo(deckLogo(deck), page)

/**
 * What the logo settings of `deck` and its `pages` ask for that cannot be done: an image with no
 * alt, or an alt with no image.
 */
export function checkLogos(
  deck: Node,
  pages: readonly Node[],
  lines: ReadonlyMap<Node, LogoLines>,
  say: (level: Finding['level'], code: FindingCode, line: number, detail?: string) => void,
): void {
  const found = new Map<string, [number, FindingCode, string]>()
  const add = (line: number | undefined, code: FindingCode, key: string) => {
    if (line !== undefined) found.set(`${line} ${code}`, [line, code, key])
  }
  const shared = lines.get(deck) ?? {}
  const image = text(deck, 'logo')
  if (image === undefined || image === 'none') add(shared.alt, 'setting-not-applied', 'logo-alt')
  for (const page of pages) {
    const own = lines.get(page) ?? {}
    const logo = logoOf(deck, page)
    if (!logo) {
      add(own.alt, 'setting-not-applied', 'logo-alt')
      continue
    }
    const at = text(page, 'logo') !== undefined ? own.logo : shared.logo
    if (logo.alt === undefined) add(at, 'missing-logo-alt', 'logo')
  }
  const order: FindingCode[] = ['missing-logo-alt', 'setting-not-applied']
  for (const [line, code, key] of [...found.values()].sort(
    (a, b) => a[0] - b[0] || order.indexOf(a[1]) - order.indexOf(b[1]),
  ))
    say('warning', code, line, key)
}

/**
 * Puts the logo a page shows in its place, as a part the layout makes: it holds the image and its
 * alt as written, no alt when none is, and is no koma of the file (ADR-0020).
 */
export function placeLogo(logo: Logo, page: Node): void {
  const [x, y, w, h] = LOGO_PLACE
  const img = node('img', [
    ['src', str(logo.src)],
    ...(logo.alt === undefined ? [] : [['alt', str(logo.alt)] as const]),
  ])
  page.children.push(
    node(
      'container',
      [
        ['name', word('logo')],
        ['role', word('logo')],
        ['x', pct(x)],
        ['y', pct(y)],
        ['w', pct(w)],
        ['h', pct(h)],
      ],
      [img],
    ),
  )
}
