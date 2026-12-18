import { MathJaxMhchemFontExtension } from '@mathjax/mathjax-mhchem-font-extension/js/svg.js'
import { liteAdaptor } from '@mathjax/src/js/adaptors/liteAdaptor.js'
import { RegisterHTMLHandler } from '@mathjax/src/js/handlers/html.js'
import { TagsFactory } from '@mathjax/src/js/input/tex/Tags.js'
import { TeX } from '@mathjax/src/js/input/tex.js'
import { mathjax } from '@mathjax/src/js/mathjax.js'
import type { SvgFontData } from '@mathjax/src/js/output/svg/FontData.js'
import { SVG } from '@mathjax/src/js/output/svg.js'
import '@mathjax/src/js/input/tex/ams/AmsConfiguration.js'
import '@mathjax/src/js/input/tex/newcommand/NewcommandConfiguration.js'
import '@mathjax/src/js/input/tex/mathtools/MathtoolsConfiguration.js'
import '@mathjax/src/js/input/tex/boldsymbol/BoldsymbolConfiguration.js'
import '@mathjax/src/js/input/tex/braket/BraketConfiguration.js'
import '@mathjax/src/js/input/tex/cancel/CancelConfiguration.js'
import '@mathjax/src/js/input/tex/color/ColorConfiguration.js'
import '@mathjax/src/js/input/tex/amscd/AmsCdConfiguration.js'
import '@mathjax/src/js/input/tex/bbox/BboxConfiguration.js'
import '@mathjax/src/js/input/tex/bussproofs/BussproofsConfiguration.js'
import '@mathjax/src/js/input/tex/cases/CasesConfiguration.js'
import '@mathjax/src/js/input/tex/centernot/CenternotConfiguration.js'
import '@mathjax/src/js/input/tex/colortbl/ColortblConfiguration.js'
import '@mathjax/src/js/input/tex/empheq/EmpheqConfiguration.js'
import '@mathjax/src/js/input/tex/enclose/EncloseConfiguration.js'
import '@mathjax/src/js/input/tex/extpfeil/ExtpfeilConfiguration.js'
import '@mathjax/src/js/input/tex/gensymb/GensymbConfiguration.js'
import '@mathjax/src/js/input/tex/mhchem/MhchemConfiguration.js'
import '@mathjax/src/js/input/tex/upgreek/UpgreekConfiguration.js'
import '@mathjax/src/js/input/tex/unicode/UnicodeConfiguration.js'
import '@mathjax/src/js/input/tex/verb/VerbConfiguration.js'
import '@mathjax/src/js/input/tex/textcomp/TextcompConfiguration.js'
import '@mathjax/src/js/input/tex/textmacros/TextMacrosConfiguration.js'
import type { MmlNode } from '@mathjax/src/js/core/MmlTree/MmlNode.js'
import * as css from 'css-tree'
import { escapeHtml } from '../html'
import type { MathEngine, MathLook } from './math-engine'
import './mathjax-physics'

const adaptor = liteAdaptor()
RegisterHTMLHandler(adaptor)
/** The TeX packages every formula reads (RND-003). */
export const packages = [
  'base',
  'ams',
  'newcommand',
  'mathtools',
  'boldsymbol',
  'braket',
  'cancel',
  'color',
  'amscd',
  'bbox',
  'bussproofs',
  'cases',
  'centernot',
  'colortbl',
  'empheq',
  'enclose',
  'extpfeil',
  'gensymb',
  'mhchem',
  'physics',
  // After physics: the bra-ket commands it shares with braket, and TeX's own names it redefines.
  'koma-physics',
  'upgreek',
  'unicode',
  'verb',
  'textcomp',
  'textmacros',
]
/**
 * mathtools registers a new tag class for every TeX input and never removes it; the class holds
 * that input, its document and its output. The input builds its tags while it is constructed, so
 * the class is kept only until then. The default tags go back to none, so the next input does not
 * reach the last formula's either. Formulas stay isolated: each input still has its own tags.
 */
type TagsClass = Parameters<typeof TagsFactory.add>[1]
let building: { name: string; tags: TagsClass } | undefined
const addTags = TagsFactory.add.bind(TagsFactory)
const createTags = TagsFactory.create.bind(TagsFactory)
TagsFactory.add = (name, tags) => {
  if (/^MathtoolsTags-\d+$/.test(name)) building = { name, tags }
  else addTags(name, tags)
}
TagsFactory.create = (name) =>
  building && name === building.name ? new building.tags() : createTags(name)

/** A TeX input of its own, so macros, labels and tags of one formula never reach another. */
function isolatedTeX() {
  try {
    return new TeX({ packages })
  } finally {
    building = undefined
    TagsFactory.setDefault('none')
  }
}

const elements = new Set([
  'svg',
  'g',
  'path',
  'rect',
  'line',
  'polyline',
  'polygon',
  'circle',
  'ellipse',
  'title',
  'text',
])

function checkPaint(value: string, style: boolean): void {
  let ast: css.CssNode
  try {
    ast = css.parse(value, {
      context: style ? 'declarationList' : 'value',
      onParseError() {
        throw new Error('Unsupported CSS content in math SVG')
      },
    })
  } catch (cause) {
    throw new Error('Unsupported CSS content in math SVG', { cause })
  }
  css.walk(ast, (node) => {
    if (
      node.type === 'Raw' ||
      node.type === 'Url' ||
      (node.type === 'Function' &&
        !/^(?:rgb|rgba|hsl|hsla|lab|lch|oklab|oklch|color|color-mix|calc|min|max|clamp)$/i.test(
          css.ident.decode(node.name),
        ))
    )
      throw new Error('External or active content in math SVG')
  })
}

/** MathJax writes ex using this font's x-height, not the surrounding body's font. */
function mathUnitsInEm(
  value: string,
  context: 'value' | 'declarationList',
  xHeight: number,
): string {
  const ast = css.parse(value, { context })
  css.walk(ast, (node) => {
    if (node.type === 'Dimension' && node.unit.toLowerCase() === 'ex') {
      const amount = Number(node.value) * xHeight
      if (!Number.isFinite(amount)) throw new Error('Invalid math length')
      node.value = String(Number(amount.toFixed(8)))
      node.unit = 'em'
    }
  })
  return css.generate(ast)
}

/** The bold of each MathML variant; one already bold, or without a bold, stays as it is. */
const BOLD: Readonly<Record<string, string>> = {
  normal: 'bold',
  italic: 'bold-italic',
  'sans-serif': 'bold-sans-serif',
  'sans-serif-italic': 'sans-serif-bold-italic',
  script: 'bold-script',
  fraktur: 'bold-fraktur',
}

/** Words in a serif math font, set in sans text: the font's own sans letters. */
const SANS: Readonly<Record<string, string>> = {
  normal: 'sans-serif',
  bold: 'bold-sans-serif',
  italic: 'sans-serif-italic',
  'bold-italic': 'sans-serif-bold-italic',
}

/**
 * The formula as the text around it (RND-003): words written with `\text{…}` take that text's
 * kind of face and weight. The rest stays regular in bold text: only the TeX makes it bold. A
 * token's own variant is the one the TeX gave it.
 */
function lookFilter(look: MathLook, mathFace: MathLook['face']) {
  return (args: unknown) => {
    const { data } = args as { data: { root: MmlNode } }
    data.root.walkTree((node: MmlNode) => {
      if (!node.isToken || node.kind !== 'mtext') return
      const variant = (node.attributes.getExplicit('mathvariant') ??
        node.attributes.getInherited('mathvariant') ??
        'normal') as string
      let next = variant
      if (look.face === 'sans' && mathFace === 'serif') next = SANS[next] ?? next
      if (look.bold) next = BOLD[next] ?? next
      if (next !== variant) node.attributes.set('mathvariant', next)
    })
  }
}

export function createMathJaxSvgEngine(font: SvgFontData, name: string): MathEngine {
  font.addExtension(MathJaxMhchemFontExtension)
  const mathFace: MathLook['face'] = name === 'fira' ? 'sans' : 'serif'
  return {
    id: `mathjax-${mathjax.version}:svg:${name}:isolated-v2-em`,
    async render({ tex, display, look }) {
      for (const char of tex) {
        const point = char.codePointAt(0) ?? 0
        if (
          (point < 32 && !'\t\r\n'.includes(char)) ||
          (point >= 0xd800 && point <= 0xdfff) ||
          point === 0xfffe ||
          point === 0xffff
        )
          throw new Error('Math source is not valid XML text')
      }
      // Each formula owns macros, labels and tags; another document cannot inherit them.
      const xHeight = font.params.x_height
      if (!(xHeight > 0 && Number.isFinite(xHeight))) throw new Error('Invalid math font metrics')
      const input = isolatedTeX()
      if (look) input.postFilters.add(lookFilter(look, mathFace), 0)
      const document = mathjax.document('', {
        InputJax: input,
        // Standalone pictures own one complete formula. MathJax's browser inline
        // breaking otherwise emits sibling SVG fragments, not one portable image.
        OutputJax: new SVG({ fontCache: 'none', fontData: font, linebreaks: { inline: false } }),
      })
      const node = await document.convertPromise(tex, { display })
      if (
        Object.keys(input.parseOptions.tags.allLabels).length ||
        input.parseOptions.tags.refUpdate ||
        input.parseOptions.tags.redo
      )
        throw new Error('Document-level math references are not supported in standalone pictures')
      // A stretched mark, as the line of \overline, is a picture inside the formula's own.
      const inside = (picture: (typeof found)[number]) => {
        for (let up = adaptor.parent(picture); up; up = adaptor.parent(up))
          if (adaptor.kind(up) === 'svg') return true
        return false
      }
      const found = adaptor.tags(node, 'svg')
      const pictures = found.filter((picture) => !inside(picture))
      const svg = pictures.length === 1 ? pictures[0] : undefined
      if (!svg) throw new Error('Math renderer did not return one complete SVG')
      const errors = adaptor
        .tags(svg, 'g')
        .filter((child) => adaptor.getAttribute(child, 'data-mml-node') === 'merror')
      const error = errors.map((child) => adaptor.getAttribute(child, 'data-mjx-error')).join('; ')
      for (const failed of errors) {
        for (const rect of adaptor.tags(failed, 'rect')) {
          if (adaptor.hasAttribute(rect, 'data-background'))
            adaptor.setAttribute(rect, 'fill', 'none')
        }
      }
      const visit = (parent: typeof svg, inError = false, inWords = false) => {
        const errorNode = inError || adaptor.getAttribute(parent, 'data-mml-node') === 'merror'
        const words = inWords || adaptor.getAttribute(parent, 'data-mml-node') === 'mtext'
        if (adaptor.getAttribute(parent, 'class')?.split(/\s+/).includes('MathJax_ref'))
          throw new Error('Document-level math references are not supported in standalone pictures')
        if (!elements.has(adaptor.kind(parent))) throw new Error('Unsupported element in math SVG')
        // Standalone images do not have MathJax's page stylesheet.
        if (
          adaptor.hasAttribute(parent, 'data-frame') ||
          adaptor.hasAttribute(parent, 'data-line')
        ) {
          adaptor.setAttribute(parent, 'stroke-width', '70')
          adaptor.setAttribute(parent, 'fill', 'none')
        }
        const classes = adaptor.getAttribute(parent, 'class')?.split(/\s+/) ?? []
        if (classes.includes('mjx-dashed')) adaptor.setAttribute(parent, 'stroke-dasharray', '140')
        if (classes.includes('mjx-dotted')) {
          adaptor.setAttribute(parent, 'stroke-linecap', 'round')
          adaptor.setAttribute(parent, 'stroke-dasharray', '0,140')
        }
        for (const { name, value } of adaptor.allAttributes(parent)) {
          if (/^on/i.test(name) || /href$/i.test(name))
            throw new Error('External or active content in math SVG')
          if (/^(?:style|fill|stroke|filter|clip-path|mask)$/i.test(name))
            checkPaint(value, name === 'style')
          if (name === 'style')
            adaptor.setAttribute(parent, name, mathUnitsInEm(value, 'declarationList', xHeight))
        }
        // Words written with \text{…} are text: a character the math font lacks, such as
        // Japanese, is drawn in the font around the formula. Elsewhere it is refused.
        if (adaptor.kind(parent) === 'text' && words && !errorNode)
          adaptor.setAttribute(parent, 'font-family', 'inherit')
        else if (adaptor.kind(parent) === 'text' && !errorNode)
          throw new Error('Math glyph is unavailable as a standalone path')
        for (const child of adaptor.childNodes(parent)) {
          if (adaptor.kind(child) !== '#text') visit(child as typeof svg, errorNode, words)
        }
      }
      visit(svg)
      const width = Number.parseFloat(adaptor.getAttribute(svg, 'width') ?? '')
      const height = Number.parseFloat(adaptor.getAttribute(svg, 'height') ?? '')
      if (!(width > 0 && height > 0 && Number.isFinite(width / height)))
        throw new Error('Invalid math SVG dimensions')
      adaptor.setAttribute(
        svg,
        'width',
        mathUnitsInEm(adaptor.getAttribute(svg, 'width') ?? '', 'value', xHeight),
      )
      adaptor.setAttribute(
        svg,
        'height',
        mathUnitsInEm(adaptor.getAttribute(svg, 'height') ?? '', 'value', xHeight),
      )
      adaptor.setAttribute(svg, 'aria-label', tex)
      adaptor.append(
        svg,
        // LiteAdaptor treats title as HTML PCDATA even when serializing XML.
        adaptor.node('title', {}, [adaptor.text(escapeHtml(tex))], 'http://www.w3.org/2000/svg'),
      )
      return {
        format: 'svg',
        markup: adaptor.serializeXML(svg),
        ratio: width / height,
        ...(error ? { error } : {}),
      }
    },
  }
}
