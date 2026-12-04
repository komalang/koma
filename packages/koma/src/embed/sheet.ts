/**
 * The styles inside an embed's shadow root (EMB-001): the app's own design tokens and syntax
 * colours, read from the app's sheets rather than copied, so a sample is coloured exactly as the
 * source pane colours it. The tokens follow the reader's light or dark preference, and an
 * `appearance="light|dark"` attribute on the element fixes one.
 */
import syntax from '../render/koma/koma-syntax.css?inline'
import tokens from '../render/styles/interface-tokens.css?raw'
import embed from './embed.css?inline'

/** The declarations of the first rule whose selector is exactly `selector`. */
export function declarations(css: string, selector: string): string {
  const at = css.indexOf(`${selector} {`)
  if (at < 0) throw Error(`tokens.css has no ${selector} rule`)
  const open = css.indexOf('{', at)
  const close = css.indexOf('}', open)
  return css
    .slice(open + 1, close)
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .trim()
}

/** The app's light and dark tokens, scoped to an embed's host. */
export function tokenSheet(css: string = tokens): string {
  const light = declarations(css, ':root')
  const dark = declarations(css, ':root[data-appearance="dark"]')
  return [
    `:host { ${light} }`,
    `@media (prefers-color-scheme: dark) { :host(:not([appearance="light"])) { ${dark} } }`,
    `:host([appearance="dark"]) { ${dark} }`,
  ].join('\n')
}

let shared: CSSStyleSheet | undefined

/** One constructed sheet shared by every embed on the page. */
export function embedSheet(): CSSStyleSheet {
  if (!shared) {
    shared = new CSSStyleSheet()
    shared.replaceSync(`${tokenSheet()}\n${syntax}\n${embed}`)
  }
  return shared
}
