/**
 * The sheet that holds the document CSS the pages of the open deck share (SRC-004), one per
 * document, first in its body: after every sheet in its head, where the deck's theme is, and
 * before every page, whose own rules follow it, so the cascade is the one a page carrying both
 * had. A view with a theme sheet of its own in the body draws its pages whole instead.
 */
const sheets = new WeakMap<Document, { element: HTMLStyleElement; rules: Map<string, string> }>()

/** Puts the shared document CSS `css`, scoped by `id`, in the sheet of `doc`. */
export function installDocumentCss(doc: Document, id: string, css: string) {
  let sheet = sheets.get(doc)
  if (!sheet) {
    const element = doc.createElement('style')
    element.dataset.komaDocumentCss = ''
    sheet = { element, rules: new Map() }
    sheets.set(doc, sheet)
  }
  if (!sheet.element.isConnected) doc.body.prepend(sheet.element)
  if (sheet.rules.get(id) === css) return
  sheet.rules.set(id, css)
  // The rules no drawn page shares any more go with the change.
  for (const old of sheet.rules.keys())
    if (old !== id && !doc.querySelector(`[data-koma-doc-css="${old}"]`)) sheet.rules.delete(old)
  sheet.element.textContent = [...sheet.rules.values()].join('\n')
}
