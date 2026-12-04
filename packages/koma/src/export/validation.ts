import type { Finding, FindingCode } from '../core/lang/core'
import type { Document } from '../core/model/deck'
import type { AnimationPlan } from '../render/motion/animation-isolation'
import { scopedStyleProblems } from '../render/styles/scoped-styles'

/** Findings that stop an export in the app and on the command line alike. */
export const BLOCKED: ReadonlySet<FindingCode> = new Set<FindingCode>([
  'unclosed-settings',
  'bad-yaml',
  'duplicate-setting',
  'misplaced-scoped-block',
  'css-file-unavailable',
])
/** A document that must not be exported as a partial rendition. */
export class ExportValidationError extends Error {
  constructor(readonly problems: readonly string[]) {
    super(problems.join('\n'))
  }
}
const byCode = (f: Finding) => `${f.code}${f.line ? ` (line ${f.line})` : ''}`
/**
 * Shared GUI/CLI admission: preserve the source, refuse an incomplete or ambiguous rendition.
 * The app says each finding in its own words through `word`; the command line keeps the code.
 */
export function exportProblems(
  deck: Document,
  animationContext?: AnimationPlan,
  animationProblems?: readonly string[],
  resources?: import('../render/styles/scoped-styles').CssImageContext,
  word: (finding: Finding) => string = byCode,
): string[] {
  return [
    ...deck.findings.filter((f) => BLOCKED.has(f.code)).map(word),
    ...(animationProblems?.length
      ? animationProblems
      : scopedStyleProblems(deck, animationContext, resources)),
  ]
}
export function assertExportable(
  deck: Document,
  animationContext?: AnimationPlan,
  resources?: import('../render/styles/scoped-styles').CssImageContext,
): void {
  const problems = exportProblems(deck, animationContext, undefined, resources)
  if (problems.length) throw new ExportValidationError(problems)
}
