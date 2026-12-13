/**
 * Showing a drawn slide at a presenting step (FMT-016, CODE-004), for the app's presenting and the
 * exported player alike. The slide is drawn once; a step only changes classes on it.
 *
 * Each function stands alone, with no outside names, because the exported player inlines it as
 * written (EXP-004).
 */

/** What a slide steps through: its boxes' steps in order, and each stepped code block's count. */
export interface StepCounts {
  boxes: readonly number[]
  code: readonly number[]
}

/** How many times Next shows more of the slide before the page turns. */
export function stepCount(plan: StepCounts): number {
  return plan.boxes.length + plan.code.reduce((count, steps) => count + steps - 1, 0)
}

/**
 * What a slide shows after `step` moves: boxes up to step `upTo` (0 for none of them), then each
 * code block's emphasis step, block by block as they are written.
 */
export function revealed(plan: StepCounts, step: number): { upTo: number; code: number[] } {
  const shownBoxes = Math.min(step, plan.boxes.length)
  let left = step - shownBoxes
  const code = plan.code.map((steps) => {
    const on = Math.min(left, steps - 1)
    left -= on
    return on
  })
  return { upTo: plan.boxes[shownBoxes - 1] ?? 0, code }
}

/** Boxes with a later step than `upTo` keep their place, unseen, so nothing moves as they appear. */
export function revealBoxes(section: Element, upTo: number | undefined) {
  for (const element of section.querySelectorAll<HTMLElement>('[data-step]')) {
    element.classList.toggle(
      'step-hidden',
      upTo !== undefined && Number(element.dataset.step) > upTo,
    )
  }
}

/** Each code block with steps emphasises the lines of its step in `codeSteps`, in written order. */
export function revealCode(section: Element, codeSteps: readonly number[]) {
  const startOf = (code: HTMLElement) =>
    Number(code.closest<HTMLElement>('[data-from]')?.dataset.from ?? 0)
  const blocks = [...section.querySelectorAll<HTMLElement>('code[data-focus-steps]')].sort(
    (a, b) => startOf(a) - startOf(b),
  )
  blocks.forEach((code, index) => {
    const steps = (code.dataset.focusSteps ?? '')
      .split('|')
      .map((one) => one.split(',').map(Number))
    const focus = steps[codeSteps[index] ?? 0] ?? []
    for (const line of code.querySelectorAll<HTMLElement>('.line[data-line]')) {
      const on = focus.includes(Number(line.dataset.line))
      line.classList.toggle('line-focus', on)
      line.classList.toggle('line-dim', !on)
    }
  })
}

/** What a drawn slide steps through, read from its page, in the order `revealCode` steps them. */
export function drawnSteps(section: Element): StepCounts {
  const startOf = (code: HTMLElement) =>
    Number(code.closest<HTMLElement>('[data-from]')?.dataset.from ?? 0)
  const boxes = new Set<number>()
  for (const element of section.querySelectorAll<HTMLElement>('[data-step]')) {
    const step = Number(element.dataset.step)
    if (Number.isFinite(step) && step > 0) boxes.add(step)
  }
  // Only a code block with more than one emphasis step carries them (CODE-004).
  const code = [...section.querySelectorAll<HTMLElement>('code[data-focus-steps]')]
    .sort((a, b) => startOf(a) - startOf(b))
    .map((block) => (block.dataset.focusSteps ?? '').split('|').length)
  return { boxes: [...boxes].sort((a, b) => a - b), code }
}
