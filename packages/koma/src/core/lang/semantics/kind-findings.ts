import type { Finding } from '../core'
import { attr, isElement, type Node, nodes, text } from '../tree'
import { MOTION_SETTINGS, resolveStepMotion } from './elements/motion'
import { isPaper, readDocumentType, readPageSize } from './pages/page-size'
import type { projectPreamble } from './project-head'
import type { projectPage } from './project-page'

/**
 * What the deck's kind says of the rest (PAGE-003), as the lightest notes: paper with no kind is
 * drawn as slides, and a document or a poster keeps, without using, what only slides use.
 */
export function kindFindings(
  head: ReturnType<typeof projectPreamble>,
  pages: readonly ReturnType<typeof projectPage>[],
  wroteStepEffect: boolean,
): Finding[] {
  const found: Finding[] = []
  const { settings, settingLines } = head
  const written = settings.size
  const size = written === undefined ? undefined : readPageSize(written)
  const sizeLine = settingLines.size
  // A kind written with a value of another type is said as a bad value, not as no kind.
  const kindWritten =
    settingLines.type !== undefined ||
    head.findings.typed.some((f) => f.code === 'bad-value' && f.detail === 'type')
  if (written !== undefined && !kindWritten && size && isPaper(size) && sizeLine !== undefined)
    found.push({ level: 'note', code: 'type-not-set', line: sizeLine, detail: written })
  const kind = settings.type === undefined ? undefined : readDocumentType(settings.type)
  if (kind !== 'article' && kind !== 'poster') {
    if (wroteStepEffect)
      for (const page of pages) found.push(...resolveStepMotion(page.node).findings)
    return found
  }
  const ignored = (line: number | undefined, detail: string) => {
    if (line !== undefined) found.push({ level: 'note', code: 'type-unused-feature', line, detail })
  }
  ignored(settingLines['total-duration'], 'total-duration')
  for (const key of MOTION_SETTINGS) ignored(settingLines[key], key)
  // A group's step and entrance effect are said once, where the group is written (LANG-027).
  const groupsSaid = new Set<number>()
  const walk = (n: Node) => {
    for (const motion of n.groupMotions ?? []) {
      if (groupsSaid.has(motion.at.from)) continue
      groupsSaid.add(motion.at.from)
      if (motion.step !== undefined) ignored(motion.line, 'step')
      if (motion.effect !== undefined) ignored(motion.line, 'step-effect')
    }
    if (text(n, 'role') === 'notes') ignored(n.line, 'notes')
    else if (isElement(n)) {
      if (attr(n, 'step') !== undefined) ignored(n.line, 'step')
      if (attr(n, 'step-effect') !== undefined) ignored(n.line, 'step-effect')
      if (attr(n, 'step-items') !== undefined) ignored(n.line, 'step-items')
    }
    for (const child of nodes(n)) walk(child)
  }
  for (const page of pages) {
    for (const { line, key } of page.slideSettings) ignored(line, key)
    walk(page.node)
  }
  return found.sort((a, b) => (a.line ?? 0) - (b.line ?? 0))
}
