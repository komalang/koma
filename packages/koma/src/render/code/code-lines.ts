/**
 * Options written after a code fence's language (CODE-001 to CODE-004):
 * `{2,4-5}` emphasises lines, `{1|2-3|5}` gives steps of them for
 * presenting, and `showLineNumbers` numbers the lines. Lines count from 1.
 * Other editors read the whole info string as a language and show plain code.
 */
export interface CodeOptions {
  /** The lines to emphasise, step by step; empty when none are. */
  focus: number[][]
  lineNumbers: boolean
}

/** Longest range of lines one part may name, so a typo cannot ask for millions. */
const MAX_RANGE = 10_000

export function codeOptions(meta: string): CodeOptions {
  const braces = /\{([^}]*)\}/.exec(meta)?.[1]
  return {
    focus: braces === undefined ? [] : stepsOf(braces),
    lineNumbers: /(?:^|\s)showLineNumbers(?:\s|$)/.test(meta),
  }
}

/** `1|2-3|5` as its steps; anything that is not a list of lines is no emphasis at all. */
function stepsOf(text: string): number[][] {
  const steps = text.split('|').map(linesOf)
  return steps.every((step) => step !== null) ? (steps as number[][]) : []
}

function linesOf(step: string): number[] | null {
  const lines = new Set<number>()
  for (const part of step.split(',')) {
    const match = /^\s*(\d+)(?:\s*-\s*(\d+))?\s*$/.exec(part)
    if (!match) return null
    const from = Number(match[1])
    const to = Number(match[2] ?? match[1])
    if (to < from || to - from > MAX_RANGE) return null
    for (let line = from; line <= to; line++) lines.add(line)
  }
  return [...lines].sort((a, b) => a - b)
}

/**
 * Each line of code as its own element, numbered, and marked as emphasised
 * or muted (by `focus`) and, in a diff, as added or removed (CODE-003).
 * `html` holds the lines' markup, `text` their source.
 */
export function codeLines(
  html: readonly string[],
  text: readonly string[],
  options: { focus?: readonly number[] | undefined; diff: boolean },
): string {
  return html
    .map((markup, index) => {
      const n = index + 1
      const source = text[index] ?? ''
      const classes = ['line']
      if (options.focus) classes.push(options.focus.includes(n) ? 'line-focus' : 'line-dim')
      if (options.diff && source.startsWith('+')) classes.push('line-add')
      if (options.diff && source.startsWith('-')) classes.push('line-del')
      return `<span class="${classes.join(' ')}" data-line="${n}">${markup}</span>`
    })
    .join('\n')
}
