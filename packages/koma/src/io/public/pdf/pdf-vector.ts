/** PDF.js operators to SVG. Unsupported drawing fails the page, never silently drops it. */
import type { PDFPageProxy } from 'pdfjs-dist'
import { undrawn } from './pdf-fix'
import { type PdfImageData, pdfImageUrl } from './pdf-image'

export interface PdfVector {
  svg: string
  width: number
  height: number
}

type Matrix = [number, number, number, number, number, number]
const IDENTITY: Matrix = [1, 0, 0, 1, 0, 0]
const multiply = (a: Matrix, b: Matrix): Matrix => [
  a[0] * b[0] + a[2] * b[1],
  a[1] * b[0] + a[3] * b[1],
  a[0] * b[2] + a[2] * b[3],
  a[1] * b[2] + a[3] * b[3],
  a[0] * b[4] + a[2] * b[5] + a[4],
  a[1] * b[4] + a[3] * b[5] + a[5],
]
const xml = (s: string) =>
  s.replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] ?? c,
  )

/** Raw PDF.js DrawOPS are pinned with the dependency and verified by real PDF tests. */
export function svgPath(data: ArrayLike<number>): string {
  const commands = ['M', 'L', 'C', 'Q', 'Z']
  const lengths = [2, 2, 6, 4, 0]
  const out: string[] = []
  for (let i = 0; i < data.length; ) {
    const op = Number(data[i++])
    const count = lengths[op]
    if (count === undefined || i + count > data.length) throw undrawn('Path')
    const values = Array.from({ length: count }, () => Number(data[i++]))
    if (!values.every(Number.isFinite)) throw new Error('Invalid PDF path')
    out.push(`${commands[op]}${values.join(' ')}`)
  }
  return out.join(' ')
}

interface Glyph {
  fontChar: string
  unicode: string
  width: number
  isSpace: boolean
  isInFont: boolean
  operatorListId?: string
  accent?: unknown
}
interface Font {
  loadedName: string
  charProcOperatorList?: Map<string, { fnArray: number[]; argsArray: unknown[][] }>
  fontMatrix?: number[]
  vertical: boolean
  isType3Font: boolean
  missingFile: boolean
}
interface Objects {
  get(id: string, callback?: (value: unknown) => void): unknown
}
interface State {
  matrix: Matrix
  fill: string
  stroke: string
  fillAlpha: number
  strokeAlpha: number
  width: number
  cap: number
  join: number
  miter: number
  dash: number[]
  dashOffset: number
  clips: string[]
  font?: Font
  fontSize: number
  textMatrix: Matrix
  x: number
  y: number
  lineX: number
  lineY: number
  char: number
  word: number
  hscale: number
  leading: number
  rise: number
  textMode: number
}

/** Converts one selected page; text comes from embedded or bundled standard glyph outlines. */
export async function pageToSvg(
  page: PDFPageProxy,
  ops: Record<string, number>,
): Promise<PdfVector> {
  const viewport = page.getViewport({ scale: 1 })
  const list = await page.getOperatorList()
  const names = new Map(Object.entries(ops).map(([key, value]) => [value, key]))
  const defs: string[] = [],
    stack: State[] = [],
    groups: { outer: string[]; alpha: number }[] = []
  let body: string[] = []
  let s: State = {
    matrix: viewport.transform as Matrix,
    fill: '#000000',
    stroke: '#000000',
    fillAlpha: 1,
    strokeAlpha: 1,
    width: 1,
    cap: 0,
    join: 0,
    miter: 10,
    dash: [],
    dashOffset: 0,
    clips: [],
    fontSize: 0,
    textMatrix: IDENTITY,
    x: 0,
    y: 0,
    lineX: 0,
    lineY: 0,
    char: 0,
    word: 0,
    hscale: 1,
    leading: 0,
    rise: 0,
    textMode: 0,
  }
  let path = '',
    pendingClip: string | undefined
  const objects = page.commonObjs as Objects
  const readObject = (id: string) =>
    new Promise<unknown>((resolve) =>
      (id.startsWith('g_') ? objects : (page.objs as Objects)).get(id, resolve),
    )
  const emit = (element: string) =>
    body.push(s.clips.reduceRight((v, id) => `<g clip-path="url(#${id})">${v}</g>`, element))
  const matrix = (m: Matrix) => `matrix(${m.join(' ')})`
  const paint = (d: string, op: string, transform = s.matrix) => {
    if (d && op !== 'endPath') {
      const fill = /fill/i.test(op),
        stroke = /stroke/i.test(op)
      emit(
        `<path d="${d}" transform="${matrix(transform)}" fill="${fill ? xml(s.fill) : 'none'}" fill-opacity="${s.fillAlpha}" fill-rule="${/eo/i.test(op) ? 'evenodd' : 'nonzero'}" stroke="${stroke ? xml(s.stroke) : 'none'}" stroke-opacity="${s.strokeAlpha}" stroke-width="${s.width}" stroke-linecap="${['butt', 'round', 'square'][s.cap]}" stroke-linejoin="${['miter', 'round', 'bevel'][s.join]}" stroke-miterlimit="${s.miter}" stroke-dasharray="${s.dash.join(' ')}" stroke-dashoffset="${s.dashOffset}"/>`,
      )
    }
    if (pendingClip) {
      const id = `pdf-clip-${defs.length}`
      defs.push(
        `<clipPath id="${id}" clipPathUnits="userSpaceOnUse"><path d="${d}" transform="${matrix(transform)}" clip-rule="${pendingClip}"/></clipPath>`,
      )
      s.clips = [...s.clips, id]
      pendingClip = undefined
    }
  }
  // The picture fills the unit square of its matrix, its first row at the top (PDF 8.9.4).
  const picture = async (image: PdfImageData) => {
    const url = await pdfImageUrl(image)
    emit(
      `<image href="${url}" x="0" y="0" width="1" height="1" preserveAspectRatio="none" opacity="${s.fillAlpha}" transform="${matrix(multiply(s.matrix, [1, 0, 0, -1, 0, 1]))}"/>`,
    )
  }
  const move = (x: number, y: number) => {
    s.x = s.lineX += x
    s.y = s.lineY += y
  }
  const show = async (glyphs: (Glyph | number)[]) => {
    const font = s.font
    if (
      !font ||
      font.missingFile ||
      font.vertical ||
      s.fontSize < 0 ||
      (s.textMode !== 0 && s.textMode !== 3)
    )
      throw undrawn('FontMode')
    let x = 0
    for (const glyph of glyphs) {
      if (typeof glyph === 'number') {
        x -= (glyph * s.fontSize) / 1000
        continue
      }
      if (glyph.accent) throw undrawn('AccentedGlyph')
      if (s.textMode !== 3 && s.fontSize !== 0) {
        const m = multiply(
          multiply(multiply(s.matrix, s.textMatrix), [s.hscale, 0, 0, 1, s.x, s.y + s.rise]),
          [s.fontSize, 0, 0, s.fontSize, x, 0],
        )
        if (font.isType3Font) {
          if (s.textMode !== 0 || !font.fontMatrix || !glyph.operatorListId)
            throw undrawn('Type3TextMode')
          const program = font.charProcOperatorList?.get(glyph.operatorListId)
          if (!program) throw undrawn('Type3Glyph')
          const glyphMatrix = multiply(m, font.fontMatrix as Matrix)
          const clips = s.clips
          try {
            for (let j = 0; j < program.fnArray.length; j++) {
              const op = names.get(program.fnArray[j] ?? -1),
                args = program.argsArray[j] ?? []
              if (op === 'setCharWidthAndBounds') {
                pendingClip = 'nonzero'
                paint(
                  `M${args[2]} ${args[3]}H${args[4]}V${args[5]}H${args[2]}Z`,
                  'endPath',
                  glyphMatrix,
                )
              } else if (op === 'constructPath') {
                const data = args[1] as ArrayLike<number>[]
                const d = args[2] ? svgPath(data[0] ?? []) : ''
                const operation = names.get(Number(args[0]))
                if (
                  !operation ||
                  !['fill', 'eoFill', 'stroke', 'fillStroke', 'eoFillStroke', 'endPath'].includes(
                    operation,
                  )
                )
                  throw undrawn('Type3Paint')
                paint(d, operation, glyphMatrix)
              } else if (op !== 'setCharWidth')
                throw undrawn('Type3Operation', { operation: String(op) })
            }
          } finally {
            s.clips = clips
          }
        } else if (glyph.isInFont === false) {
          // PDF.js core fonts may have no space outline. Keep its advance, not .notdef.
          // isSpace controls PDF word spacing; a CID-encoded U+0020 may set it false.
          if (glyph.unicode !== ' ') throw undrawn('Glyph')
        } else {
          const outline = objects.get(`${font.loadedName}_path_${glyph.fontChar}`) as
            | { path?: ArrayLike<number> }
            | undefined
          if (!outline?.path) throw undrawn('GlyphOutline')
          paint(svgPath(outline.path), ['fill', 'stroke', 'fillStroke'][s.textMode] ?? 'endPath', m)
        }
      }
      x +=
        glyph.width * s.fontSize * (font.fontMatrix?.[0] ?? 0.001) +
        s.char +
        (glyph.isSpace ? s.word : 0)
    }
    s.x += x * s.hscale
  }
  for (let i = 0; i < list.fnArray.length; i++) {
    if (i > 200000 || body.length > 200000) throw new Error('PDF drawing exceeds the limit')
    const name = names.get(Number(list.fnArray[i]))
    const a = list.argsArray[i] ?? []
    switch (name) {
      case 'dependency':
        for (const id of a) await readObject(id)
        break
      case 'save':
        stack.push({ ...s, clips: [...s.clips] })
        break
      case 'restore': {
        const saved = stack.pop()
        if (!saved) throw new Error('Invalid PDF state')
        s = saved
        break
      }
      case 'transform':
        s.matrix = multiply(s.matrix, a)
        break
      case 'setLineWidth':
        s.width = a[0]
        break
      case 'setLineCap':
        s.cap = a[0]
        break
      case 'setLineJoin':
        s.join = a[0]
        break
      case 'setMiterLimit':
        s.miter = a[0]
        break
      case 'setDash':
        s.dash = a[0]
        s.dashOffset = a[1]
        break
      case 'setFillRGBColor':
        s.fill = a[0]
        break
      case 'setStrokeRGBColor':
        s.stroke = a[0]
        break
      case 'setFillTransparent':
        s.fillAlpha = 0
        break
      case 'setStrokeTransparent':
        s.strokeAlpha = 0
        break
      case 'setGState':
        for (const [key, value] of a[0]) {
          if (key === 'ca') s.fillAlpha = value
          else if (key === 'CA') s.strokeAlpha = value
          else if (key === 'LW') s.width = value
          else if (key === 'LC') s.cap = value
          else if (key === 'LJ') s.join = value
          else if (key === 'ML') s.miter = value
          else if (key === 'D') {
            s.dash = value[0]
            s.dashOffset = value[1]
          } else if ((key === 'BM' && value === 'source-over') || (key === 'SMask' && !value)) {
            /* Default compositing. */
          } else throw undrawn('GraphicsState', { key })
        }
        break
      case 'clip':
        pendingClip = 'nonzero'
        break
      case 'eoClip':
        pendingClip = 'evenodd'
        break
      case 'constructPath':
        path = a[2] ? svgPath(a[1][0]) : ''
        {
          const operation = names.get(a[0])
          if (
            !operation ||
            ![
              'stroke',
              'closeStroke',
              'fill',
              'eoFill',
              'fillStroke',
              'eoFillStroke',
              'closeFillStroke',
              'closeEOFillStroke',
              'endPath',
            ].includes(operation)
          )
            throw undrawn('PathPaint')
          paint(path, operation)
        }
        path = ''
        break
      case 'endPath':
        paint(path, 'endPath')
        path = ''
        break
      case 'beginText':
        s.textMatrix = IDENTITY
        s.x = s.y = s.lineX = s.lineY = 0
        break
      case 'endText':
        break
      case 'setFont':
        s.font = (await readObject(a[0])) as Font
        s.fontSize = a[1]
        break
      case 'setCharSpacing':
        s.char = a[0]
        break
      case 'setWordSpacing':
        s.word = a[0]
        break
      case 'setHScale':
        s.hscale = a[0] / 100
        break
      case 'setLeading':
        s.leading = -a[0]
        break
      case 'setTextRise':
        s.rise = a[0]
        break
      case 'setTextRenderingMode':
        s.textMode = a[0]
        break
      case 'setTextMatrix':
        s.textMatrix = a[0]
        s.x = s.y = s.lineX = s.lineY = 0
        break
      case 'moveText':
        move(a[0], a[1])
        break
      case 'setLeadingMoveText':
        s.leading = a[1]
        move(a[0], a[1])
        break
      case 'nextLine':
        move(0, s.leading)
        break
      case 'showText':
        await show(a[0])
        break
      case 'paintFormXObjectBegin':
        stack.push({ ...s, clips: [...s.clips] })
        if (a[0]) s.matrix = multiply(s.matrix, a[0])
        if (a[1]) {
          const [x, y, right, bottom] = a[1]
          pendingClip = 'nonzero'
          paint(`M${x} ${y}H${right}V${bottom}H${x}Z`, 'endPath')
        }
        break
      case 'paintFormXObjectEnd': {
        const saved = stack.pop()
        if (!saved) throw new Error('Invalid PDF form')
        s = saved
        break
      }
      case 'paintImageXObject':
        await picture((await readObject(String(a[0]))) as PdfImageData)
        break
      case 'paintInlineImageXObject':
        await picture(a[0] as PdfImageData)
        break
      // A transparency group drawn with normal compositing is its content at the group's
      // opacity; knockout, soft masks and a grey blending space would change the colours.
      case 'beginGroup': {
        const group = a[0] as { knockout?: boolean; smask?: unknown; isGray?: boolean }
        if (group.knockout || group.smask || group.isGray) throw undrawn('TransparencyGroup')
        groups.push({ outer: body, alpha: s.fillAlpha })
        stack.push({ ...s, clips: [...s.clips] })
        body = []
        s.fillAlpha = s.strokeAlpha = 1
        break
      }
      case 'endGroup': {
        const group = groups.pop()
        const saved = stack.pop()
        if (!group || !saved) throw new Error('Invalid PDF group')
        const content = body.join('')
        body = group.outer
        s = saved
        if (content)
          body.push(group.alpha === 1 ? content : `<g opacity="${group.alpha}">${content}</g>`)
        break
      }
      case 'beginMarkedContentProps':
        if (a[0] === 'OC') throw undrawn('OptionalContent')
        break
      case 'beginMarkedContent':
      case 'endMarkedContent':
      case 'markPoint':
        break
      case 'setRenderingIntent':
      case 'setFlatness':
        break
      default:
        throw undrawn('Operation', { operation: String(name ?? list.fnArray[i]) })
    }
  }
  if (stack.length || groups.length || pendingClip) throw new Error('Incomplete PDF graphics state')
  return {
    width: viewport.width,
    height: viewport.height,
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${viewport.width} ${viewport.height}" width="${viewport.width}" height="${viewport.height}"><defs>${defs.join('')}</defs>${body.join('')}</svg>`,
  }
}
