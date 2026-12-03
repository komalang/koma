import { escapeHtml } from '../html'
import { type MathRenderer, mathProfileKey } from './math-engine'
import { drawMath } from './math-renderer'

/** Stable source markers: async results never enter the document model or history. */
export function renderMath(
  tex: string,
  display: boolean,
  renderer: MathRenderer = drawMath,
): string {
  return `<span class="math-render" data-math-tex="${escapeHtml(JSON.stringify(tex))}" data-math-display="${display ? 'block' : 'inline'}" data-math-profile="${escapeHtml(mathProfileKey(renderer.profile))}" data-math-status="pending" role="img" aria-label="${escapeHtml(tex)}" aria-busy="true">${escapeHtml(tex)}</span>`
}

/** JSON protects CR, NUL and unpaired code units from HTML attribute normalization. */
export function mathSource(element: Element): string {
  const value: unknown = JSON.parse(element.getAttribute('data-math-tex') ?? 'null')
  if (typeof value !== 'string') throw new Error('Invalid math source marker')
  return value
}
