import type { EntranceTiming, TurnTiming } from '../measure-motion'

export interface SlideMotion {
  transition?: TurnTiming
  entrances: EntranceTiming[]
}

const marker = (index: number) => `\uE000koma-entry-${index}\uE000`

/** Used only until the library has assigned shape IDs; author-facing names are restored. */
export function motionName(name: string, motion: SlideMotion, timing: EntranceTiming): string {
  const index = motion.entrances.push(timing) - 1
  return name + marker(index)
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

interface Target extends EntranceTiming {
  shape: number
}

function timingXml(steps: ReadonlyMap<number, Target[]>): string {
  if (!steps.size) return ''
  let serial = 2
  const id = () => ++serial
  const targetOf = (shape: number) => `<p:tgtEl><p:spTgt spid="${shape}"/></p:tgtEl>`
  const start = (delay: '0' | 'indefinite') =>
    `<p:stCondLst><p:cond delay="${delay}"/></p:stCondLst>`
  const on = (event: 'onPrev' | 'onNext') =>
    `<p:cond evt="${event}" delay="0"><p:tgtEl><p:sldTgt/></p:tgtEl></p:cond>`
  const entry = (target: Target, first: boolean) => {
    const active = target.duration > 0 ? target.effect : 'appear'
    const preset = active === 'appear' ? 1 : active === 'fade' ? 10 : 22
    const subtype = active === 'rise' ? 1 : 0
    const delay = start('0')
    const shape = targetOf(target.shape)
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
  const marked = /(<p:cNvPr\b[^>]*?\bid=")(\d+)(" name="[^"]*)\uE000koma-entry-(\d+)\uE000(?=")/gu
  const written = xml.replace(
    marked,
    (_whole, open: string, original: string, name: string, index: string) => {
      const source = Number(original)
      const shape = duplicates.has(source) ? next++ : source
      const timing = motion.entrances[Number(index)]
      if (timing) {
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
