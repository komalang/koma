import type { EntranceTiming, TurnTiming } from '../measure-motion'

/**
 * What of a text shape enters (LANG-045, EXP-009): its paragraphs from `st` to `end`, counted from
 * 0 and both included, or its background, the box the paragraphs are written on.
 */
export type ShapePart = { st: number; end: number } | 'background'

interface Entrance extends EntranceTiming {
  part?: ShapePart
}

export interface SlideMotion {
  transition?: TurnTiming
  entrances: Entrance[]
}

const marker = (index: number) => `\uE000koma-entry-${index}\uE000`

/** Whether a name already carries an entrance, given to a part of its shape. */
export const hasMotion = (name: string) => name.includes('\uE000koma-entry-')

/**
 * Used only until the library has assigned shape IDs; author-facing names are restored. A shape
 * whose paragraphs enter apart carries one entrance for each.
 */
export function motionName(
  name: string,
  motion: SlideMotion,
  timing: EntranceTiming,
  part?: ShapePart,
): string {
  const index = motion.entrances.push(part ? { ...timing, part } : timing) - 1
  return name + marker(index)
}

/**
 * The name of a text shape whose paragraphs enter on their items' clicks (LANG-045, EXP-009): one
 * range for each paragraph line, so a reader that takes only a range's first paragraph
 * (LibreOffice) still shows each one on its step; with a frame that enters itself, the box the
 * paragraphs are written on enters with the frame.
 */
export function paragraphMotionName(
  name: string,
  motion: SlideMotion,
  paragraphs: readonly { timing: EntranceTiming | undefined; count: number }[],
  frame: EntranceTiming | undefined,
  box: boolean,
): string {
  let named = frame && box ? motionName(name, motion, frame, 'background') : name
  let at = 0
  for (const { timing, count } of paragraphs)
    for (let line = 0; line < count; line++, at++)
      if (timing) named = motionName(named, motion, timing, { st: at, end: at })
  return named
}

const officeMilliseconds = (duration: number) =>
  Math.min(0x7fffffff, Math.max(1, Math.round(duration)))

function transitionXml({ effect, duration }: TurnTiming): string {
  if (duration === 0) return ''
  const speed = duration <= 500 ? 'fast' : duration <= 750 ? 'med' : 'slow'
  const child = effect === 'push' ? '<p:push dir="l"/>' : '<p:fade/>'
  return (
    '<mc:AlternateContent xmlns:mc="http://schemas.openxmlformats.org/markup-compatibility/2006" xmlns:p14="http://schemas.microsoft.com/office/powerpoint/2010/main">' +
    `<mc:Choice Requires="p14"><p:transition spd="${speed}" p14:dur="${officeMilliseconds(duration)}">${child}</p:transition></mc:Choice>` +
    `<mc:Fallback><p:transition spd="${speed}">${child}</p:transition></mc:Fallback></mc:AlternateContent>`
  )
}

interface Target extends Entrance {
  shape: number
}

function timingXml(steps: ReadonlyMap<number, Target[]>): string {
  if (!steps.size) return ''
  let serial = 2
  const id = () => ++serial
  const targetOf = (shape: number, part: ShapePart | undefined) => {
    if (part === undefined) return `<p:tgtEl><p:spTgt spid="${shape}"/></p:tgtEl>`
    const inner =
      part === 'background'
        ? '<p:bg/>'
        : `<p:txEl><p:pRg st="${part.st}" end="${part.end}"/></p:txEl>`
    return `<p:tgtEl><p:spTgt spid="${shape}">${inner}</p:spTgt></p:tgtEl>`
  }
  const start = (delay: '0' | 'indefinite') =>
    `<p:stCondLst><p:cond delay="${delay}"/></p:stCondLst>`
  const on = (event: 'onPrev' | 'onNext') =>
    `<p:cond evt="${event}" delay="0"><p:tgtEl><p:sldTgt/></p:tgtEl></p:cond>`
  const entry = (target: Target, first: boolean) => {
    const active = target.duration > 0 ? target.effect : 'appear'
    const preset = active === 'appear' ? 1 : active === 'fade' ? 10 : 22
    const subtype = active === 'rise' ? 1 : 0
    const delay = start('0')
    const shape = targetOf(target.shape, target.part)
    const visibility = `<p:set><p:cBhvr><p:cTn id="${id()}" dur="1" fill="hold">${delay}</p:cTn>${shape}<p:attrNameLst><p:attrName>style.visibility</p:attrName></p:attrNameLst></p:cBhvr><p:to><p:strVal val="visible"/></p:to></p:set>`
    const filter = active === 'fade' ? 'fade' : 'wipe(up)'
    const motion =
      active === 'appear'
        ? ''
        : `<p:animEffect transition="in" filter="${filter}"><p:cBhvr><p:cTn id="${id()}" dur="${officeMilliseconds(target.duration)}"/>${shape}</p:cBhvr></p:animEffect>`
    return `<p:par><p:cTn id="${id()}" presetID="${preset}" presetClass="entr" presetSubtype="${subtype}" fill="hold" nodeType="${first ? 'clickEffect' : 'withEffect'}">${delay}<p:childTnLst>${visibility}${motion}</p:childTnLst></p:cTn></p:par>`
  }
  const groups = [...steps]
    .sort(([a], [b]) => a - b)
    .map(
      ([, targets]) =>
        `<p:par><p:cTn id="${id()}" fill="hold">${start('indefinite')}<p:childTnLst>${targets.map((target, index) => entry(target, index === 0)).join('')}</p:childTnLst></p:cTn></p:par>`,
    )
    .join('')
  return (
    '<p:timing><p:tnLst><p:par><p:cTn id="1" dur="indefinite" restart="never" nodeType="tmRoot">' +
    '<p:childTnLst><p:seq concurrent="1" nextAc="seek"><p:cTn id="2" dur="indefinite" nodeType="mainSeq">' +
    `<p:childTnLst>${groups}</p:childTnLst></p:cTn><p:prevCondLst>${on('onPrev')}</p:prevCondLst>` +
    `<p:nextCondLst>${on('onNext')}</p:nextCondLst></p:seq></p:childTnLst></p:cTn></p:par></p:tnLst></p:timing>`
  )
}

/**
 * Add a turn and grouped entrance timings after the slide data. The package's existing connector
 * pass sees restored names and can still resolve holders against the IDs of the final shapes.
 */
export function withSlideMotion(xml: string, motion: SlideMotion | undefined): string {
  if (!motion || (!motion.transition && !motion.entrances.length)) return xml
  const steps = new Map<number, Target[]>()
  const shapeIds = [...xml.matchAll(/<p:cNvPr\b[^>]*\bid="(\d+)"/gu)].map((match) =>
    Number(match[1]),
  )
  const duplicates = new Set<number>()
  const used = new Set<number>()
  let next = 1
  for (const shape of shapeIds) {
    if (used.has(shape)) duplicates.add(shape)
    used.add(shape)
    next = Math.max(next, shape + 1)
  }
  const marked =
    /(<p:cNvPr\b[^>]*?\bid=")(\d+)(" name="[^"\uE000]*)((?:\uE000koma-entry-\d+\uE000)+)(?=")/gu
  const written = xml.replace(
    marked,
    (_whole, open: string, original: string, name: string, markers: string) => {
      const source = Number(original)
      const shape = duplicates.has(source) ? next++ : source
      for (const [, index] of markers.matchAll(/koma-entry-(\d+)/gu)) {
        const timing = motion.entrances[Number(index)]
        if (!timing) continue
        const targets = steps.get(timing.step) ?? []
        targets.push({ ...timing, shape })
        steps.set(timing.step, targets)
      }
      return `${open}${shape}${name}`
    },
  )
  const transition = motion.transition ? transitionXml(motion.transition) : ''
  const timing = timingXml(steps)
  return written.replace('</p:sld>', `${transition}${timing}</p:sld>`)
}
