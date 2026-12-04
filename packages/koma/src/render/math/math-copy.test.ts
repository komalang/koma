// @vitest-environment jsdom
import { JSDOM } from 'jsdom'
import { afterEach, expect, it, vi } from 'vitest'
import { renderMath } from './math'
import { copyMathSelection, installMathCopy, mathCopyScript } from './math-copy'

afterEach(() => {
  document.getSelection()?.removeAllRanges()
  document.body.replaceChildren()
})
function select(node: Node, doc = document) {
  const range = doc.createRange()
  range.selectNodeContents(node)
  doc.getSelection()?.removeAllRanges()
  doc.getSelection()?.addRange(range)
}
function clipboard(doc = document) {
  const event = doc.createEvent('Event')
  event.initEvent('copy', true, true)
  const values = new Map<string, string>(),
    setData = vi.fn((kind: string, value: string) => values.set(kind, value))
  Object.defineProperty(event, 'clipboardData', { value: { setData } })
  return { event: event as ClipboardEvent, values, setData }
}
function ready(node: HTMLElement) {
  for (const math of node.querySelectorAll<HTMLElement>('.math-render')) {
    math.dataset.mathStatus = 'ready'
    math.innerHTML = '<svg><path d="M0 0"/></svg>'
  }
}

it('RND-003: copying selected body text preserves TeX and rich SVG without duplicating accessible text', () => {
  const root = document.createElement('div')
  const tex = '\\frac{1}{2} + a\\b\r\n\ufeffx'
  root.innerHTML = `<p>Before <strong>${renderMath(tex, false)}</strong> after</p>`
  document.body.append(root)
  ready(root)
  select(root)
  const copy = clipboard()
  copyMathSelection(copy.event)
  expect(copy.event.defaultPrevented).toBe(true)
  expect(copy.values.get('text/plain')).toBe(`Before $${tex}$ after`)
  expect(copy.values.get('text/html')).toContain('<svg>')
  expect(copy.values.get('text/html')).toContain('<strong>')
})

it('RND-003 LANG-019: a display formula-only selection copies the standard three-line form', () => {
  const root = document.createElement('div')
  root.innerHTML = renderMath('x^2', true)
  document.body.append(root)
  ready(root)
  const path = root.querySelector('svg')
  if (!path) throw Error('Missing SVG fixture')
  select(path)
  const copy = clipboard()
  copyMathSelection(copy.event)
  expect(copy.values.get('text/plain')).toBe('$$\nx^2\n$$')
  expect(copy.values.get('text/html')).toContain('math-render')
})

it('RND-003 LANG-019: display math inside a wider selection sits on its own three lines', () => {
  const root = document.createElement('div')
  root.innerHTML = `<p>Before</p><p>${renderMath('a+b', true)}</p><p>Next ${renderMath('y', false)}</p>`
  document.body.append(root)
  ready(root)
  select(root)
  const copy = clipboard()
  copyMathSelection(copy.event)
  expect(copy.values.get('text/plain')).toBe('Before\n$$\na+b\n$$\nNext $y$')
})

it.each(['cm-editor', 'editable', 'pending', 'prevented', 'no math'])(
  'RND-003 BOX-012: preserves native/source copy behavior: %s',
  (kind) => {
    const root = document.createElement('div')
    root.innerHTML = kind === 'no math' ? '<p>Ordinary selection</p>' : renderMath('x', false)
    document.body.append(root)
    if (kind !== 'pending') ready(root)
    if (kind === 'cm-editor') root.className = 'cm-editor'
    if (kind === 'editable') root.setAttribute('contenteditable', 'true')
    select(root.firstChild ?? root)
    const copy = clipboard()
    if (kind === 'prevented') copy.event.preventDefault()
    copyMathSelection(copy.event)
    expect(copy.setData).not.toHaveBeenCalled()
  },
)

it('RND-003: document handlers share one listener and disposal restores native copy', () => {
  const root = document.createElement('div')
  root.innerHTML = renderMath('x', false)
  document.body.append(root)
  ready(root)
  select(root)
  const a = installMathCopy(document),
    b = installMathCopy(document)
  try {
    a()
    const first = clipboard()
    document.dispatchEvent(first.event)
    expect(first.setData).toHaveBeenCalledTimes(2)
    b()
    const second = clipboard()
    document.dispatchEvent(second.event)
    expect(second.setData).not.toHaveBeenCalled()
  } finally {
    a()
    b()
  }
})

it('EXP-004: standalone HTML installs the same self-contained copy script without a renderer', () => {
  const dom = new JSDOM(`<p>Value ${renderMath('x', false)}</p>`, { runScripts: 'outside-only' })
  try {
    const doc = dom.window.document,
      p = doc.querySelector('p')
    if (!p) throw Error('Missing paragraph fixture')
    ready(p)
    select(p, doc)
    dom.window.eval(mathCopyScript())
    const copy = clipboard(doc)
    doc.dispatchEvent(copy.event)
    expect(copy.values.get('text/plain')).toBe('Value $x$')
  } finally {
    dom.window.close()
  }
})
