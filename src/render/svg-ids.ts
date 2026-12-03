/**
 * Makes the IDs inside each drawing under `root` its own, by adding `mark`
 * and a count, and points the drawing's references at them. A diagram
 * names its arrowheads and gradients by ID, and the same diagram drawn
 * twice in one page repeats them, so a reference can land on a copy that
 * is not shown, such as the editor's when only the printed deck is
 * (EXP-001, DGM-001).
 */
export function ownSvgIds(root: ParentNode, mark: string) {
  let count = 0
  for (const svg of root.querySelectorAll('svg')) {
    const named = [...svg.querySelectorAll('[id]')]
    if (named.length === 0) continue
    count += 1
    const renamed = new Map(named.map((element) => [element.id, `${element.id}-${mark}${count}`]))
    for (const element of named) element.id = renamed.get(element.id) ?? element.id
    const refer = (value: string) =>
      value
        .replace(/url\(\s*(['"]?)#([^'")\s]+)\1\s*\)/g, (whole, quote: string, id: string) =>
          renamed.has(id) ? `url(${quote}#${renamed.get(id)}${quote})` : whole,
        )
        .replace(/^#(.+)$/, (whole, id: string) =>
          renamed.has(id) ? `#${renamed.get(id)}` : whole,
        )
    for (const element of [svg, ...svg.querySelectorAll('*')]) {
      for (const attribute of [...element.attributes]) {
        if (attribute.name === 'id') continue
        const changed = refer(attribute.value)
        if (changed !== attribute.value) element.setAttribute(attribute.name, changed)
      }
    }
    // Ids named in the drawing's own style rules, if any are left.
    for (const style of svg.querySelectorAll('style')) {
      let text = style.textContent ?? ''
      for (const [from, to] of renamed) text = text.replaceAll(`#${from}`, `#${to}`)
      style.textContent = text
    }
  }
}
