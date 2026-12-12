import type { Child } from '../lang/tree'

export interface StepCue {
  isCue: boolean
  memo: string
}

/**
 * Classifies a note stage-direction label (`[[…]]`, LANG-004): `[[>]]` alone or `[[> memo]]`
 * (`>` followed by horizontal whitespace) is a step-advance cue during Read Aloud (PRS-011).
 * Expressions like `[[>0.99]]` without whitespace after `>` remain ordinary stage directions.
 */
export function parseStepCue(label: string): StepCue {
  const trimmed = label.trim()
  if (trimmed === '>') return { isCue: true, memo: '' }
  const match = /^>[ \t]+(.+)$/s.exec(trimmed)
  if (match?.[1]) return { isCue: true, memo: match[1].trim() }
  return { isCue: false, memo: trimmed }
}

/** Removes the leading `>` and following horizontal whitespace from a step-cue direction's children. */
export function stripStepCueMarker(children: readonly Child[]): Child[] {
  let stripped = false
  const out: Child[] = []
  for (const child of children) {
    if (!stripped && typeof child === 'string') {
      const next = child.replace(/^[ \t]*>(?:[ \t]+|$)/, '')
      stripped = true
      if (next.length > 0) out.push(next)
      continue
    }
    out.push(child)
  }
  return out
}
