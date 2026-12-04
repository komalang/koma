import JSZip from 'jszip'
import { expect, it } from 'vitest'
import type { Frame } from '../measure/measure-types'
import { buildPptx } from './pptx'
import { motionName, type SlideMotion, withSlideMotion } from './pptx-motion'

it('EXP-009: a turn has its speed fallback and marked shapes receive unique timing targets', () => {
  const slide: SlideMotion = { transition: { effect: 'push', duration: 620 }, entrances: [] }
  const one = motionName('Group One', slide, { step: 2, effect: 'rise', duration: 330 })
  const two = motionName('Group Two', slide, { step: 2, effect: 'fade', duration: 275 })
  const xml =
    '<p:sld><p:cSld><p:spTree>' +
    `<p:cNvPr id="2" name="${one}"/><p:cNvPr id="2" name="${two}"/>` +
    '</p:spTree></p:cSld></p:sld>'
  const result = withSlideMotion(xml, slide)
  expect(result).toContain('<p:cNvPr id="3" name="Group One"/>')
  expect(result).toContain('<p:cNvPr id="4" name="Group Two"/>')
  expect(result).toContain('p14:dur="620"><p:push dir="l"/>')
  expect(result).toContain('<mc:Fallback><p:transition spd="med"><p:push dir="l"/>')
  expect(result).toContain('<p:spTgt spid="3"/>')
  expect(result).toContain('<p:spTgt spid="4"/>')
  expect(result).toContain('filter="wipe(up)"')
  expect(result).toContain('filter="fade"')
  expect(result.match(/nodeType="clickEffect"/g)).toHaveLength(1)
  expect(result.match(/nodeType="withEffect"/g)).toHaveLength(1)
  const ids = [...result.matchAll(/<p:cTn id="(\d+)"/g)].map((entry) => entry[1])
  expect(new Set(ids).size).toBe(ids.length)
  expect(result).toMatch(/<\/mc:AlternateContent><p:timing>.*<\/p:timing><\/p:sld>$/)
})

it('EXP-009: all pieces made for an entering frame are timed, in order by step', async () => {
  const frame = (label: string): Frame => ({
    x: 30,
    y: 50,
    w: 300,
    h: 80,
    r: 0,
    paragraphs: [{ level: 0, runs: [{ text: label }], fontSize: 16, spaceBefore: 0 }],
    pictures: [],
  })
  const together = {
    ...frame('Frame with a side rule'),
    look: { fill: '778899', bar: { color: '334455', width: 4 } },
    entrance: { step: 5, effect: 'fade', duration: 655 } as const,
  }
  const early = {
    ...frame('Earlier'),
    entrance: { step: 1, effect: 'appear', duration: 250 } as const,
  }
  const blob = await buildPptx([{ frames: [together, early], images: [], notes: '' }], {
    width: 1920,
    height: 1080,
  })
  const zip = await JSZip.loadAsync(await blob.arrayBuffer())
  const xml = (await zip.file('ppt/slides/slide1.xml')?.async('string')) ?? ''
  expect(xml).not.toContain('koma-entry')
  expect(xml).toContain('dur="655"')
  expect(xml.match(/presetID="\d+"/g)).toEqual([
    'presetID="1"',
    'presetID="10"',
    'presetID="10"',
    'presetID="10"',
  ])
  expect(xml.match(/nodeType="clickEffect"/g)).toHaveLength(2)
  expect(xml.match(/nodeType="withEffect"/g)).toHaveLength(2)
  const included = new Set([...xml.matchAll(/<p:cNvPr id="(\d+)"/g)].map((match) => match[1]))
  const animated = [...xml.matchAll(/<p:spTgt spid="(\d+)"/g)].map((match) => match[1])
  expect(new Set(animated).size).toBe(4)
  expect(animated.every((id) => included.has(id))).toBe(true)
})

it('EXP-009: a page with no motion keeps the library output', () => {
  const xml = '<p:sld><p:cSld/></p:sld>'
  expect(withSlideMotion(xml, { entrances: [] })).toBe(xml)
})

it('EXP-009 LANG-045: a frame’s items enter as its paragraphs, its box with the frame', async () => {
  const item = (text: string, step?: number) => ({
    level: 0,
    runs: [{ text }],
    fontSize: 16,
    spaceBefore: 0,
    ...(step ? { entrance: { step, effect: 'fade', duration: 250 } as const } : {}),
  })
  const box: Frame = {
    x: 30,
    y: 50,
    w: 300,
    h: 200,
    r: 0,
    look: { fill: 'eef3f8' },
    entrance: { step: 1, effect: 'appear', duration: 250 },
    paragraphs: [item('With the box'), item('Two lines\nof one item', 2), item('Last', 3)],
    pictures: [],
  }
  const blob = await buildPptx([{ frames: [box], images: [], notes: '' }], {
    width: 1920,
    height: 1080,
  })
  const zip = await JSZip.loadAsync(await blob.arrayBuffer())
  const xml = (await zip.file('ppt/slides/slide1.xml')?.async('string')) ?? ''
  expect(xml).not.toContain('koma-entry')
  const clicks = xml.split('nodeType="clickEffect"').slice(1)
  const targets = clicks.map((click) => [
    ...click.matchAll(/<p:spTgt spid="\d+">(<p:bg\/>|<p:txEl><p:pRg st="(\d+)" end="\d+"\/>)/g),
  ])
  // Its box and first paragraph on click 1; the two paragraphs of the second item on click 2.
  expect(targets.map((click) => [...new Set(click.map(([, , st]) => st ?? 'bg'))])).toEqual([
    ['bg', '0'],
    ['1', '2'],
    ['3'],
  ])
  expect(xml.match(/<a:p>|<a:p\b/g)).toHaveLength(4)
})
