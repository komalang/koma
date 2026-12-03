/**
 * Lines as PowerPoint connectors (INS-010, INS-011): each line a `p:cxnSp` from one end to the
 * other, each end connected to a box held by it (`a:stCxn`, `a:endCxn`) at the side it meets, so
 * the line follows the box when it is moved in PowerPoint, and each head in its shape. The
 * library writes no connectors, so a placeholder it does write is replaced in the slide's XML.
 */
import type { HeadSize, Side } from '../../core/lang/semantics/elements/koma-line'
import { elbowPoints, type Point, smoothPieces } from '../../core/model/connect'
import type { Connector, CurveShape } from '../measure'
import { pxToEmu, pxToPoints } from '../units'

/** A box a connector can hold on to: its shape's connection sites differ by its geometry. */
export type Holder = 'rect' | 'ellipse'

/** What a slide's connectors need to be written: each one by its placeholder's name. */
export interface SlideConnectors {
  /** Each line by the name of the placeholder written for it. */
  lines: Map<string, Connector>
  /** Each box a line may hold on to, by the name its shape is given, with its geometry. */
  holders: Map<string, Holder>
  /** Each curve by the name of the placeholder written for it (LANG-031). */
  curves?: Map<string, CurveShape>
}

/** The name of the placeholder for a curve, unique in the file. */
export const curvePlaceholderName = (index: number) => `koma-curve-${index}`

/** The name of the placeholder for a line, unique in the file. */
export const placeholderName = (index: number) => `koma-connector-${index}`
/** The name a box's shape is given, so a connector can find it on its slide. */
export const holderName = (id: string) => `#${id}`

/**
 * The connection site of a side: a rectangle's are its top, left, bottom and right; an
 * ellipse's eight go round from its top, a side every other one.
 */
const SITES: Record<Holder, Record<Side, number>> = {
  rect: { top: 0, left: 1, bottom: 2, right: 3 },
  ellipse: { top: 0, left: 2, bottom: 4, right: 6 },
}

/** PowerPoint's names for the head shapes (INS-011). */
const PPTX_HEADS = {
  triangle: 'triangle',
  stealth: 'stealth',
  open: 'arrow',
  dot: 'oval',
  diamond: 'diamond',
} as const

/** PowerPoint's names for the head sizes, its width and length at the same step (INS-011). */
const PPTX_HEAD_SIZES = { sm: 'sm', md: 'med', lg: 'lg' } as const

const escapeAttribute = (value: string) =>
  value.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;')

/** A line's head as PowerPoint writes it at one end, in its shape and size, or nothing for none. */
function headXml(
  end: 'headEnd' | 'tailEnd',
  shape: Connector['heads'][number],
  size: HeadSize = 'lg',
): string {
  if (shape === 'none') return ''
  const step = PPTX_HEAD_SIZES[size]
  return `<a:${end} type="${PPTX_HEADS[shape]}" w="${step}" len="${step}"/>`
}

const escapeText = (value: string) =>
  value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

/** A line's label text box (`p:sp` with `txBox="1"`) for grouping with the line (EXP-010). */
function labelBoxXml(id: string, name: string, label: NonNullable<Connector['label']>): string {
  const x = pxToEmu(label.x)
  const y = pxToEmu(label.y)
  const cx = Math.max(pxToEmu(label.w), 1)
  const cy = Math.max(pxToEmu(label.h), 1)
  const paragraphs = label.paragraphs
    .map((p) => {
      const runs = p.runs
        .flatMap((run) => {
          const sz = Math.max(100, Math.round(pxToPoints(run.fontSize ?? p.fontSize) * 100))
          const attrs = [`sz="${sz}"`]
          if (run.bold) attrs.push('b="1"')
          if (run.italic) attrs.push('i="1"')
          if (run.underline) attrs.push('u="sng"')
          if (run.strike) attrs.push('strike="sngStrike"')
          if (run.superscript) attrs.push('baseline="30000"')
          else if (run.subscript) attrs.push('baseline="-25000"')
          if (run.lang) attrs.push(`lang="${escapeAttribute(run.lang)}"`)
          const fill = run.color
            ? `<a:solidFill><a:srgbClr val="${escapeAttribute(run.color)}"/></a:solidFill>`
            : ''
          const face = run.face ?? p.face
          const fonts = face
            ? `<a:latin typeface="${escapeAttribute(face)}"/><a:ea typeface="${escapeAttribute(face)}"/>`
            : ''
          const rPr = `<a:rPr ${attrs.join(' ')}>${fill}${fonts}</a:rPr>`
          const parts = run.text.split('\n')
          return parts.flatMap((part, idx) => [
            ...(idx > 0 ? [`<a:br>${rPr}</a:br>`] : []),
            ...(part
              ? [`<a:r>${rPr}<a:t xml:space="preserve">${escapeText(part)}</a:t></a:r>`]
              : []),
          ])
        })
        .join('')
      return `<a:p><a:pPr algn="ctr"/>${runs}</a:p>`
    })
    .join('')
  return `<p:sp><p:nvSpPr><p:cNvPr id="${id}" name="${escapeAttribute(name)}"/><p:cNvSpPr txBox="1"/><p:nvPr/></p:nvSpPr><p:spPr><a:xfrm><a:off x="${x}" y="${y}"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom><a:noFill/><a:ln><a:noFill/></a:ln></p:spPr><p:txBody><a:bodyPr wrap="none" lIns="0" tIns="0" rIns="0" bIns="0" anchor="ctr"><a:noAutofit/></a:bodyPr><a:lstStyle/>${paragraphs}</p:txBody></p:sp>`
}

/** Bounding box in logical px enclosing a line and its label (EXP-010). */
function groupBounds(line: Connector, label: NonNullable<Connector['label']>) {
  const xs = [
    ...(line.points ? line.points.map(([x]) => x) : [line.x1, line.x2]),
    label.x,
    label.x + label.w,
  ]
  const ys = [
    ...(line.points ? line.points.map(([, y]) => y) : [line.y1, line.y2]),
    label.y,
    label.y + label.h,
  ]
  const left = Math.min(...xs)
  const top = Math.min(...ys)
  return {
    x: pxToEmu(left),
    y: pxToEmu(top),
    cx: Math.max(pxToEmu(Math.max(...xs) - left), 1),
    cy: Math.max(pxToEmu(Math.max(...ys) - top), 1),
  }
}

/** A connector's XML, with the id and name its placeholder had (grouped when labeled, EXP-010). */
export function connectorXml(
  id: string,
  name: string,
  line: Connector,
  shapes: ReadonlyMap<string, { id: string; holder: Holder }>,
  allocId?: () => string,
): string {
  const held = (end: 'stCxn' | 'endCxn', target: Connector['from']) => {
    const shape = target && shapes.get(holderName(target.id))
    return target && shape
      ? `<a:${end} id="${shape.id}" idx="${SITES[shape.holder][target.side]}"/>`
      : ''
  }
  const lineShape = (shapeId: string, shapeName: string) => {
    if (line.points) return freeformXml(shapeId, shapeName, line)
    const { geometry, xfrm } = placement(line)
    const stroke = strokeXml(line)
    return `<p:cxnSp><p:nvCxnSpPr><p:cNvPr id="${shapeId}" name="${escapeAttribute(shapeName)}"/><p:cNvCxnSpPr>${held('stCxn', line.from)}${held('endCxn', line.to)}</p:cNvCxnSpPr><p:nvPr/></p:nvCxnSpPr><p:spPr>${xfrm}<a:prstGeom prst="${geometry}"><a:avLst/></a:prstGeom>${stroke}</p:spPr></p:cxnSp>`
  }
  if (!line.label) return lineShape(id, name)
  const next =
    allocId ??
    (() => {
      let seq = Number(id) + 1000
      return () => String(seq++)
    })()
  const lineId = next()
  const labelId = next()
  const b = groupBounds(line, line.label)
  return `<p:grpSp><p:nvGrpSpPr><p:cNvPr id="${id}" name="${escapeAttribute(name)}"/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr><a:xfrm><a:off x="${b.x}" y="${b.y}"/><a:ext cx="${b.cx}" cy="${b.cy}"/><a:chOff x="${b.x}" y="${b.y}"/><a:chExt cx="${b.cx}" cy="${b.cy}"/></a:xfrm></p:grpSpPr>${lineShape(lineId, `${name} Line`)}${labelBoxXml(labelId, `${name} Label`, line.label)}</p:grpSp>`
}

/** A colour as PowerPoint writes it, with its alpha when it is see-through. */
const colourXml = (color: string, alpha?: number) =>
  alpha === undefined
    ? `<a:srgbClr val="${color}"/>`
    : `<a:srgbClr val="${color}"><a:alpha val="${Math.round(alpha * 100_000)}"/></a:srgbClr>`

/** A line's or curve's outline: its width, colour, dash and heads (INS-004, INS-010, INS-011). */
function strokeXml(
  line: Pick<Connector, 'width' | 'color' | 'dash' | 'heads' | 'sizes' | 'opacity'>,
): string {
  // A dash and its gap are each written in thousandths of a percent of the line's width.
  const dash = line.dash?.length
    ? `<a:custDash>${pairs(line.dash)
        .map(
          ([d, sp]) =>
            `<a:ds d="${Math.round((d / line.width) * 100_000)}" sp="${Math.round((sp / line.width) * 100_000)}"/>`,
        )
        .join('')}</a:custDash>`
    : '<a:prstDash val="solid"/>'
  // A faded stroke keeps its colour and takes the alpha, in thousandths of a percent.
  const color = colourXml(line.color, line.opacity)
  return `<a:ln w="${pxToEmu(line.width)}" cap="${line.heads.includes('triangle') ? 'flat' : 'rnd'}"><a:solidFill>${color}</a:solidFill>${dash}<a:round/>${headXml('headEnd', line.heads[0], line.sizes?.[0])}${headXml('tailEnd', line.heads[1], line.sizes?.[1])}</a:ln>`
}

/** One step of a freeform's path: a new start, a straight piece, or a cubic piece to its last point. */
type PathStep = { move: Point } | { line: Point } | { cubic: [Point, Point, Point] }

/**
 * A freeform shape (INS-015, LANG-031): its path's steps, placed over the rectangle around their
 * points (and a cubic's controls), which the path is measured in, so it can be moved and resized
 * in PowerPoint; its heads are the line ends PowerPoint draws at the path's start and end.
 */
function freeformShapeXml(
  id: string,
  name: string,
  steps: readonly PathStep[],
  stroke: Pick<Connector, 'width' | 'color' | 'dash' | 'heads' | 'sizes' | 'opacity'> & {
    noStroke?: true
  },
  fill?: CurveShape['fill'],
): string {
  const rings = fill?.rings ?? []
  const all = [
    ...steps.flatMap((step) =>
      'move' in step ? [step.move] : 'line' in step ? [step.line] : step.cubic,
    ),
    ...rings.flat(),
  ]
  const xs = all.map(([x]) => x)
  const ys = all.map(([, y]) => y)
  const [left, top] = [Math.min(...xs), Math.min(...ys)]
  const w = Math.max(pxToEmu(Math.max(...xs) - left), 1)
  const h = Math.max(pxToEmu(Math.max(...ys) - top), 1)
  const pt = ([x, y]: Point) => `<a:pt x="${pxToEmu(x - left)}" y="${pxToEmu(y - top)}"/>`
  const path = steps
    .map((step) =>
      'move' in step
        ? `<a:moveTo>${pt(step.move)}</a:moveTo>`
        : 'line' in step
          ? `<a:lnTo>${pt(step.line)}</a:lnTo>`
          : `<a:cubicBezTo>${step.cubic.map(pt).join('')}</a:cubicBezTo>`,
    )
    .join('')
  const xfrm = `<a:xfrm><a:off x="${pxToEmu(left)}" y="${pxToEmu(top)}"/><a:ext cx="${w}" cy="${h}"/></a:xfrm>`
  // A fill is a path of its own, before the line so it lies under it, closed and not stroked
  // (LANG-031); the line's path is not filled.
  const area = rings.length
    ? `<a:path w="${w}" h="${h}" stroke="0">${rings
        .map(
          ([first, ...rest]) =>
            `<a:moveTo>${pt(first as Point)}</a:moveTo>${rest.map((p) => `<a:lnTo>${pt(p)}</a:lnTo>`).join('')}<a:close/>`,
        )
        .join('')}</a:path>`
    : ''
  const line =
    stroke.noStroke || !path ? '' : `<a:path w="${w}" h="${h}" fill="none">${path}</a:path>`
  const geometry = `<a:custGeom><a:avLst/><a:gdLst/><a:ahLst/><a:cxnLst/><a:rect l="0" t="0" r="r" b="b"/><a:pathLst>${area}${line}</a:pathLst></a:custGeom>`
  const paint =
    fill && rings.length
      ? `<a:solidFill>${colourXml(fill.color, fill.alpha)}</a:solidFill>`
      : '<a:noFill/>'
  const outline = stroke.noStroke ? '<a:ln><a:noFill/></a:ln>' : strokeXml(stroke)
  return `<p:sp><p:nvSpPr><p:cNvPr id="${id}" name="${escapeAttribute(name)}"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr><p:spPr>${xfrm}${geometry}${paint}${outline}</p:spPr></p:sp>`
}

/**
 * A curve as a freeform (LANG-031): one path through its points, a new start where it breaks,
 * over a closed path for its fill when it has one.
 */
export function curveXml(id: string, name: string, curve: CurveShape): string {
  const steps = curve.runs
    .filter((run) => run.length > 0)
    .flatMap((run): PathStep[] => [
      { move: run[0] as Point },
      ...run.slice(1).map((p): PathStep => ({ line: p })),
    ])
  return freeformShapeXml(id, name, steps, curve, curve.fill)
}

/**
 * A line through more than two points as a freeform (INS-015): a path from its first point,
 * straight to each next one (`a:lnTo`), or for a smooth line, the same cubic pieces the slide
 * draws (`a:cubicBezTo`), with the line's outline and heads.
 */
function freeformXml(id: string, name: string, line: Connector): string {
  const [first, ...rest] = (line.points ?? []) as Point[]
  const steps: PathStep[] = [
    { move: first as Point },
    ...(line.smooth
      ? smoothPieces([first as Point, ...rest]).map(
          (cubic): PathStep => ({
            cubic,
          }),
        )
      : rest.map((point): PathStep => ({ line: point }))),
  ]
  return freeformShapeXml(id, name, steps, line)
}

/** A dash list as dash and gap pairs, repeated once when it is odd, as CSS repeats it. */
function pairs(list: number[]): [number, number][] {
  const even = list.length % 2 ? [...list, ...list] : list
  const out: [number, number][] = []
  for (let i = 0; i < even.length; i += 2) out.push([even[i] as number, even[i + 1] as number])
  return out
}

/** A slide's XML with each line's placeholder replaced by its connector. */
export function withConnectors(xml: string, slide: SlideConnectors): string {
  if (!slide.lines.size && !slide.curves?.size) return xml
  const shapes = new Map<string, { id: string; holder: Holder }>()
  let maxId = 1
  for (const match of xml.matchAll(/<p:cNvPr id="(\d+)" name="([^"]*)"/g)) {
    const num = Number(match[1])
    if (Number.isFinite(num) && num > maxId) maxId = num
    const name = (match[2] as string)
      .replace(/&quot;/g, '"')
      .replace(/&lt;/g, '<')
      .replace(/&amp;/g, '&')
    const holder = slide.holders.get(name)
    if (holder && !shapes.has(name)) shapes.set(name, { id: match[1] as string, holder })
  }
  const allocId = () => String(++maxId)
  return xml.replace(/<p:sp>(?:(?!<p:sp>).)*?<\/p:sp>/gs, (shape) => {
    const curve = /<p:cNvPr id="(\d+)" name="(koma-curve-\d+)"/.exec(shape)
    const drawn = curve && slide.curves?.get(curve[2] as string)
    if (curve && drawn) return curveXml(curve[1] as string, `Curve ${curve[1]}`, drawn)
    const found = /<p:cNvPr id="(\d+)" name="(koma-connector-\d+)"/.exec(shape)
    const line = found && slide.lines.get(found[2] as string)
    if (!found || !line) return shape
    return connectorXml(found[1] as string, `Connector ${found[1]}`, line, shapes, allocId)
  })
}

/**
 * Where a connector is and which of PowerPoint's connectors it is: straight, or bent once or twice
 * for an elbow line, curved once or twice for a curved one (INS-012). PowerPoint's bent connectors leave their start across, so one that
 * leaves up or down is turned a quarter; flips put its start at the line's start.
 */
function placement(line: Connector): { geometry: string; xfrm: string } {
  const path = line.elbow
    ? elbowPoints({
        ...line,
        ...(line.elbow[0] === '-' ? {} : { fromSide: line.elbow[0] }),
        ...(line.elbow[1] === '-' ? {} : { toSide: line.elbow[1] }),
      })
    : []
  // A curved line takes the curved connector of the same plan, which bends where the bent one turns.
  const kind = line.curved ? 'curvedConnector' : 'bentConnector'
  const geometry =
    path.length === 4 ? `${kind}3` : path.length === 3 ? `${kind}2` : 'straightConnector1'
  const [first, second] = path
  const turned = geometry !== 'straightConnector1' && first?.[0] === second?.[0]
  const [dx, dy] = [line.x2 - line.x1, line.y2 - line.y1]
  const [w, h] = turned ? [Math.abs(dy), Math.abs(dx)] : [Math.abs(dx), Math.abs(dy)]
  const [cx, cy] = [(line.x1 + line.x2) / 2, (line.y1 + line.y2) / 2]
  // The start as the shape has it, from its middle, flipped and then turned.
  const startOf = (flipH: boolean, flipV: boolean) => {
    const [a, b] = [flipH ? w / 2 : -w / 2, flipV ? h / 2 : -h / 2]
    return turned ? [-b, a] : [a, b]
  }
  const want = [line.x1 - cx, line.y1 - cy]
  const flips = [
    [false, false],
    [true, false],
    [false, true],
    [true, true],
  ].find(([flipH, flipV]) => {
    const [a, b] = startOf(flipH as boolean, flipV as boolean)
    return (
      Math.abs((a as number) - (want[0] as number)) < 0.01 &&
      Math.abs((b as number) - (want[1] as number)) < 0.01
    )
  }) ?? [false, false]
  const attributes = [
    turned ? ' rot="5400000"' : '',
    flips[0] ? ' flipH="1"' : '',
    flips[1] ? ' flipV="1"' : '',
  ].join('')
  const off = `<a:off x="${pxToEmu(cx - w / 2)}" y="${pxToEmu(cy - h / 2)}"/>`
  const ext = `<a:ext cx="${pxToEmu(w)}" cy="${pxToEmu(h)}"/>`
  return { geometry, xfrm: `<a:xfrm${attributes}>${off}${ext}</a:xfrm>` }
}
