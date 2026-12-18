/**
 * The text a formula sits in (RND-003): bold when that text is drawn bold, and the kind of face
 * it is set in. Only words written with `\text{…}` take that kind and weight; the formula itself
 * keeps the math font's regular weight, and what the TeX makes bold stays bold.
 */
export interface MathLook {
  readonly bold: boolean
  readonly face: 'sans' | 'serif'
}

/** Renderer results are derived output; TeX and source positions stay with the caller. */
export interface MathRequest {
  readonly tex: string
  readonly display: boolean
  /** Unset is regular text in the math font's own face, as a formula drawn on its own. */
  readonly look?: MathLook | undefined
}

/** A look as one attribute value, `bold sans`, and back; unknown words are ignored. */
export const mathLookKey = (look: MathLook | undefined) =>
  look ? `${look.bold ? 'bold ' : ''}${look.face}` : ''

export function mathLookOf(key: string | undefined): MathLook | undefined {
  if (!key) return undefined
  const words = key.split(/\s+/)
  return { bold: words.includes('bold'), face: words.includes('serif') ? 'serif' : 'sans' }
}

/** Fixed per renderer instance, never inferred from TeX or persisted in source. */
export interface MathProfile {
  readonly engine: string
  readonly font: string
  readonly options: string
}

/** Who asks for a drawing; a drawing nobody still wants is not started (PRS-002). */
export interface MathDrawOptions {
  /** Whether the view asking still wants it; unset always does. */
  readonly current?: (() => boolean) | undefined
}

export interface MathRenderer {
  (request: MathRequest, options?: MathDrawOptions): Promise<MathDrawing>
  readonly profile: MathProfile
  /**
   * The drawing already made for `request`, without waiting, so a view can show it in the frame
   * it draws: undefined while it is still being drawn, after it failed, or when never asked.
   */
  readonly peek?: ((request: MathRequest) => MathDrawing | undefined) | undefined
}

export const mathProfileKey = (profile: MathProfile) =>
  JSON.stringify([profile.engine, profile.font, profile.options])

export interface MathDrawing {
  readonly format: 'svg' | 'html' | 'mathml'
  readonly markup: string
  readonly ratio: number
  readonly error?: string
}

export interface MathIssue {
  readonly tex: string
  readonly detail: string
}

/** Shared output diagnostic, independent of any DOM or particular file format. */
export class MathOutputError extends Error {
  constructor(readonly issues: readonly MathIssue[]) {
    super(issues.map(({ tex, detail }) => `${tex}: ${detail}`).join('\n'))
    this.name = 'MathOutputError'
  }
}

/** Each instance fixes its engine, font and options for its entire cache lifetime. */
export interface MathEngine {
  readonly id: string
  render(request: MathRequest): Promise<MathDrawing>
}

/**
 * How any engine's drawing sits in the page, so measurement and text diagnostics never name an
 * engine. The view puts each drawing in `.math-render`; an engine that adds text only for
 * assistive technology marks it with `data-math-assistive` (MathJax SVG adds none).
 */
export const MATH_PARTS = Object.freeze({
  /** What paints the formula: measured for its marks, not the space its block takes. */
  drawn: '.math-render > svg',
  /** Present only for assistive technology; never counted as visible or colliding text. */
  assistiveOnly: '[data-math-assistive]',
})
