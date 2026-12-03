import { fenceCloses, fenceOpen } from './markdown/markdown'

// The reader's own test for `$$…$$` lives in `parseBlocks`, which the komalang site bundles;
// this is the same rule for the editors.
/** A one-line display formula, `$$…$$`, as the reader takes it; `$$` alone opens a block. */
const oneLineMath = (line: string) => /^\$\$(.+)\$\$$/.exec(line.trim())
/** A line that starts or ends display math as the reader reads it: `$$` alone, or `$$…$$`. */
export const displayMathLine = (line: string) => line.trim() === '$$' || !!oneLineMath(line)

/**
 * Whether each line is code or display math, fences included, as the reader reads them: a code
 * fence closes on its own mark, a `$$` block only on `$$` alone, and `$$…$$` is one line.
 */
export function verbatimLines(lines: readonly string[]): boolean[] {
  let code: string | undefined
  let math = false
  return lines.map((line) => {
    if (code !== undefined) {
      if (fenceCloses(line, code)) code = undefined
      return true
    }
    if (math) {
      if (line.trim() === '$$') math = false
      return true
    }
    const fence = fenceOpen(line)
    if (fence) code = fence.mark
    else if (line.trim() === '$$') math = true
    return !!fence || displayMathLine(line)
  })
}
