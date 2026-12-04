/** Self-contained so standalone HTML can install clipboard behavior without an engine. */
export function copyMathSelection(event: ClipboardEvent): void {
  if (event.defaultPrevented || !event.clipboardData) return
  const doc =
    (event.currentTarget as Node | null)?.nodeType === 9
      ? (event.currentTarget as Document)
      : document
  const selection = doc.getSelection()
  if (!selection || selection.isCollapsed || selection.rangeCount !== 1) return
  const editor = '.cm-editor,input,textarea,[contenteditable]:not([contenteditable="false"])'
  for (const node of [selection.anchorNode, selection.focusNode, event.target as Node | null]) {
    const element = node?.nodeType === 1 ? (node as Element) : node?.parentElement
    if (element?.closest(editor)) return
  }
  const range = selection.getRangeAt(0)
  const original = range.cloneContents()
  const marker = '[data-math-tex][data-math-display][data-math-status="ready"]'
  const closest = (node: Node) =>
    (node.nodeType === 1 ? (node as Element) : node.parentElement)?.closest(marker)
  const start = closest(range.startContainer),
    end = closest(range.endContainer)
  const single = start && start === end ? start : undefined
  if (!single && !original.querySelector(marker)) return
  const visual = doc.createElement('div')
  visual.append((single ?? original).cloneNode(true))
  // Display math is copied in the formatter's standard three-line form (LANG-019) so a paste is
  // already formatted; inline math keeps its one-line `$…$`.
  const block = (element: Element) => element.getAttribute('data-math-display') === 'block'
  const tex = (element: Element) => {
    const source: unknown = JSON.parse(element.getAttribute('data-math-tex') ?? 'null')
    if (typeof source !== 'string') throw new Error('Invalid math source marker')
    return block(element) ? `$$\n${source}\n$$` : `$${source}$`
  }
  let out = ''
  const text = (node: Node): void => {
    if (node.nodeType === 3) {
      out += node.textContent ?? ''
      return
    }
    if (node.nodeType === 1) {
      const element = node as Element
      if (element.matches(marker)) {
        if (!block(element)) out += tex(element)
        else out += `${out && !out.endsWith('\n') ? '\n' : ''}${tex(element)}\n`
        return
      }
      if (element.tagName === 'BR') {
        out += '\n'
        return
      }
      if (/^(?:SVG|SCRIPT|STYLE)$/i.test(element.tagName)) return
    }
    const start = out.length
    for (const child of node.childNodes) text(child)
    if (
      node.nodeType === 1 &&
      /^(?:P|DIV|LI|PRE|H[1-6]|TR|BLOCKQUOTE)$/i.test((node as Element).tagName) &&
      (out.length === start || !out.endsWith('\n'))
    )
      out += '\n'
  }
  let plain: string
  try {
    if (single) plain = tex(single)
    else {
      text(original)
      plain = out.replace(/\n$/, '')
    }
  } catch {
    return
  }
  event.clipboardData.setData('text/plain', plain)
  event.clipboardData.setData('text/html', visual.innerHTML)
  event.preventDefault()
}

const installed = new WeakMap<Document, { count: number; stop(): void }>()
/** One handler per document, shared by its slide and presenter views. */
export function installMathCopy(doc: Document): () => void {
  let entry = installed.get(doc)
  if (!entry) {
    doc.addEventListener('copy', copyMathSelection)
    entry = { count: 0, stop: () => doc.removeEventListener('copy', copyMathSelection) }
    installed.set(doc, entry)
  }
  entry.count++
  let active = true
  return () => {
    if (!active) return
    active = false
    if (--entry.count === 0) {
      entry.stop()
      installed.delete(doc)
    }
  }
}

export const mathCopyScript = () =>
  `document.addEventListener('copy', (${copyMathSelection.toString()}));`
