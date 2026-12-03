/**
 * Code blocks (RND-002, RND-005). Code is shown as escaped text; colouring
 * goes in `renderCode`, the one place that turns code into markup. A fence
 * of a diagram's kind is its drawing once drawn (DGM-001).
 */

import { diagramFor, isDiagramKind } from '../diagram/diagram'
import { escapeHtml } from '../html'
import { codeLines, codeOptions } from './code-lines'
import { highlight, highlightLines } from './highlight'

/**
 * `<code>` for a block of code in the given language ('' when none). With
 * options, or in a diff, each line is its own element (CODE-001 to CODE-003);
 * emphasis shows the first step until presenting moves it (CODE-004).
 */
function renderCode(code: string, language: string, meta = ''): string {
  const options = codeOptions(meta)
  const diff = language === 'diff'
  const classes = [...(language ? [`language-${language}`] : [])]
  if (options.lineNumbers) classes.push('line-numbers')
  const className = classes.length > 0 ? ` class="${escapeHtml(classes.join(' '))}"` : ''
  if (options.focus.length === 0 && !options.lineNumbers && !diff) {
    return `<code${className}>${highlight(code, language) ?? escapeHtml(code)}</code>`
  }
  const text = code.split('\n')
  const html = highlightLines(code, language) ?? text.map(escapeHtml)
  // Line numbers take as many digits as the last one has.
  const digits = options.lineNumbers ? ` style="--line-digits:${String(text.length).length}"` : ''
  const lines = codeLines(html, text, { focus: options.focus[0], diff })
  // Presenting moves the emphasis through these steps (CODE-004).
  const steps =
    options.focus.length > 1
      ? ` data-focus-steps="${options.focus.map((step) => step.join(',')).join('|')}"`
      : ''
  return `<code${className}${digits}${steps}>${lines}</code>`
}

/** A block of code in its language, or the diagram it draws (DGM-001). */
export function codeBlock(
  language: string,
  meta: string,
  body: string,
  attributes: string,
): string {
  if (isDiagramKind(language)) {
    const diagram = diagramFor(language, body)
    // Only the drawing: its source is for editing and stays out of what is shared (DGM-006).
    if (diagram && 'svg' in diagram) return `<div class="diagram"${attributes}>${diagram.svg}</div>`
    // A diagram that cannot be drawn shows its source, marked as an error (DGM-001).
    if (diagram) {
      const title = ` title="${escapeHtml(diagram.error)}"`
      return `<pre class="diagram-error"${attributes}${title}>${renderCode(body, '')}</pre>`
    }
  }
  return `<pre${attributes}>${renderCode(body, language, meta)}</pre>`
}
