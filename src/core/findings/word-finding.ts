/**
 * One finding in words: a finding the source pane names on hover keeps that name, a layout
 * finding keeps the toolbar's wording (LANG-018), with its line when it has one. The words come
 * from `say`: KomaDocs' messages in the app, the embeds' own on komalang.org.
 */
import type { Finding } from '../lang/core'
import { FINDING_HINTS, findingTitle, findingValues } from './finding-titles'
import { layoutNotice } from './layout-notice'
import type { SayFinding } from './words'

export function wordFinding(finding: Finding, say: SayFinding, source = ''): string {
  const hints = (finding.hints ?? []).map((hint) => say(FINDING_HINTS[hint]))
  const notice = layoutNotice(finding, source, say, hints)
  if (notice !== undefined) return notice
  const title = findingTitle(finding)
  const detail = title
    ? say(title, findingValues(finding))
    : `${finding.code}${finding.detail ? ` ${finding.detail}` : ''}`
  const hinted = [detail, ...hints].join(' ')
  return finding.line ? say('settingsProblemLine', { line: finding.line, detail: hinted }) : hinted
}
