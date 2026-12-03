import * as css from 'css-tree'
import { escapeHtml } from '../render/html'
import type { MathLook, MathRenderer } from '../render/math/math-engine'
import { MathOutputError } from '../render/math/math-engine'
import { drawMath } from '../render/math/math-renderer'

/** A formula drawn as SVG: the picture, and its width over its height. */
export interface FormulaSvg {
  svg: string
  ratio: number
}

/** Concrete CSS colors only: no inherited variables, URLs or attribute injection. */
function formulaColor(value: string): string {
  try {
    const ast = css.parse(value, { context: 'value' })
    if (!css.lexer.matchType('color', ast).matched || /^currentcolor$/i.test(value.trim()))
      throw new Error('Not a concrete color')
    css.walk(ast, (node) => {
      if (
        (node.type === 'Identifier' &&
          css.ident.decode(node.name).toLowerCase() === 'currentcolor') ||
        node.type === 'Raw' ||
        node.type === 'Url' ||
        (node.type === 'Function' &&
          /^(?:var|env|attr|url|expression)$/i.test(css.ident.decode(node.name)))
      )
        throw new Error('Unresolved color dependency')
    })
    return escapeHtml(value)
  } catch (cause) {
    throw new Error('Unsupported formula color', { cause })
  }
}

/**
 * A formula as a standalone SVG of paths in `color`, for a picture in an
 * exported file (EXP-002, Q-016). Invalid TeX rejects the output with the same
 * diagnostic as other snapshot barriers, rather than exporting an error picture.
 */
export async function formulaSvg(
  tex: string,
  options: {
    display: boolean
    color: string
    look?: MathLook | undefined
    mathRenderer?: MathRenderer | undefined
  },
): Promise<FormulaSvg> {
  const color = formulaColor(options.color)
  const drawn = await (options.mathRenderer ?? drawMath)({
    tex,
    display: options.display,
    look: options.look,
  })
  if (drawn.error) throw new MathOutputError([{ tex, detail: drawn.error }])
  if (drawn.format !== 'svg') throw new Error('The math engine cannot produce standalone SVG')
  return {
    svg: drawn.markup.replace(
      /\b(fill|stroke)="currentColor"/g,
      (_, name: string) => `${name}="${color}"`,
    ),
    ratio: drawn.ratio,
  }
}

/**
 * `svg` with its own size set to `width` by `height` pixels; its view box
 * keeps the drawing. A size its style gives, as a diagram's ems, goes.
 */
export const sizedSvg = (svg: string, width: number, height: number) =>
  svg.replace(/^<svg ([^>]*)>/, (_, attributes: string) => {
    const kept = attributes
      .replace(/\s*\b(?<!-)(?:width|height)="[^"]*"/g, '')
      .replace(/\bstyle="([^"]*)"/, (__, style: string) => {
        const rest = style
          .split(';')
          .filter((declaration) => !/^\s*(?:max-)?(?:width|height)\s*:/.test(declaration))
          .join(';')
        return `style="${rest.trim()}"`
      })
    return `<svg width="${Math.ceil(width)}" height="${Math.ceil(height)}" ${kept.trim()}>`
  })
