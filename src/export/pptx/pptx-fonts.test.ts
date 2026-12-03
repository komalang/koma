// @vitest-environment jsdom
import JSZip from 'jszip'
import { describe, expect, it } from 'vitest'
import type { Frame } from '../measure'
import type { Paragraph } from '../paragraphs'
import { buildPptx } from './pptx'
import { facesThatExist, type OfficePlatform, officeFaces, officePlatform } from './pptx-fonts'

const PAGE = { width: 1920, height: 1080 }

/** What the library writes for a run in a face, outside a table and in one. */
const LIBRARY_RUN = (face: string) =>
  `<a:rPr lang="ja-JP"><a:latin typeface="${face}" pitchFamily="34" charset="0"/><a:ea typeface="${face}" pitchFamily="34" charset="-122"/><a:cs typeface="${face}" pitchFamily="34" charset="-120"/></a:rPr>`
const LIBRARY_CELL = (face: string) =>
  `<a:rPr lang="ja-JP"><a:latin typeface="${face}" charset="0"/><a:ea typeface="${face}" charset="0"/><a:cs typeface="${face}" charset="0"/></a:rPr>`

const slotOf = (xml: string, tag: 'latin' | 'ea' | 'cs') =>
  new RegExp(`<a:${tag} typeface="([^"]*)"(?: pitchFamily="(\\d+)")?(?: charset="(-?\\d+)")?`).exec(
    xml,
  )

describe('EXP-002: PowerPoint names faces the computer has, Japanese in a Japanese face', () => {
  it('names the bundled faces as the system faces of their kind on a Mac and on Windows', () => {
    const latin = (face: string, platform: OfficePlatform) =>
      officeFaces(face, platform).latin.typeface
    const ea = (face: string, platform: OfficePlatform) => officeFaces(face, platform).ea.typeface
    expect(latin('Noto Sans CJK JP', 'mac')).toBe('Hiragino Sans')
    expect(latin('Noto Sans CJK JP Medium', 'mac')).toBe('Hiragino Sans W5')
    expect(latin('Noto Serif CJK JP', 'mac')).toBe('Hiragino Mincho ProN')
    expect(latin('Noto Sans Mono CJK JP', 'mac')).toBe('Menlo')
    expect(ea('Noto Sans Mono CJK JP', 'mac')).toBe('Hiragino Sans')
    expect(latin('Noto Sans CJK JP', 'windows')).toBe('Yu Gothic')
    expect(latin('Noto Sans CJK JP Medium', 'windows')).toBe('Yu Gothic Medium')
    expect(latin('Noto Serif CJK JP', 'windows')).toBe('Yu Mincho')
    expect(latin('Noto Sans Mono CJK JP', 'windows')).toBe('Consolas')
    expect(ea('Noto Sans Mono CJK JP', 'windows')).toBe('MS Gothic')
    // Elsewhere (Linux has the Noto CJK faces) the drawn names stay.
    expect(latin('Noto Sans CJK JP', 'other')).toBe('Noto Sans CJK JP')
    expect(ea('Noto Serif CJK JP', 'other')).toBe('Noto Serif CJK JP')
  })

  it('keeps a face the deck names, with a Japanese face for its Japanese when it has none', () => {
    expect(officeFaces('Georgia', 'mac')).toMatchObject({
      latin: { typeface: 'Georgia', charset: 0 },
      ea: { typeface: 'Hiragino Sans', charset: -128 },
    })
    expect(officeFaces('Georgia', 'windows').ea.typeface).toBe('Yu Gothic')
    // A face with Japanese of its own sets its Japanese too.
    for (const face of ['Noto Sans JP', 'Hiragino Kaku Gothic ProN', 'Meiryo', '游ゴシック'])
      expect(officeFaces(face, 'mac')).toMatchObject({
        latin: { typeface: face, charset: -128 },
        ea: { typeface: face, charset: -128 },
      })
  })

  it('reads a face as Japanese by its whole name, not by a part of a word', () => {
    expect(officeFaces('Ipanema Sans', 'mac')).toMatchObject({
      latin: { typeface: 'Ipanema Sans', charset: 0 },
      ea: { typeface: 'Hiragino Sans' },
    })
    expect(officeFaces('IPAexGothic', 'mac').ea.typeface).toBe('IPAexGothic')
  })

  it('marks every East Asian slot Japanese, not Chinese or Western', () => {
    for (const platform of ['mac', 'windows', 'other'] as const)
      for (const face of ['Noto Sans CJK JP', 'Noto Sans Mono CJK JP', 'Georgia', 'Noto Sans JP'])
        expect(officeFaces(face, platform).ea.charset).toBe(-128)
  })

  it('rewrites the slots the library writes, in a run and in a table cell', () => {
    for (const xml of [LIBRARY_RUN('Noto Sans CJK JP'), LIBRARY_CELL('Noto Sans CJK JP')]) {
      const out = facesThatExist(xml, 'mac')
      expect(slotOf(out, 'latin')?.slice(1)).toEqual(['Hiragino Sans', '34', '-128'])
      expect(slotOf(out, 'ea')?.slice(1)).toEqual(['Hiragino Sans', '34', '-128'])
      // The complex-script slot is the theme's, not a Chinese-marked copy.
      expect(out).not.toContain('<a:cs ')
      expect(out).not.toContain('Noto')
      // In the order the schema asks: latin, then ea.
      expect(out).toMatch(/<a:latin [^>]*\/><a:ea [^>]*\/><\/a:rPr>/)
    }
  })

  it('names the Japanese face for a face written for Latin alone, and a bullet in its Latin face', () => {
    const number = facesThatExist(
      '<a:rPr lang="en-US" sz="1650"><a:latin typeface="Noto Sans CJK JP"/></a:rPr>',
      'windows',
    )
    expect(slotOf(number, 'latin')?.[1]).toBe('Yu Gothic')
    expect(slotOf(number, 'ea')?.[1]).toBe('Yu Gothic')
    expect(facesThatExist('<a:buFont typeface="Noto Sans CJK JP"/>', 'mac')).toBe(
      '<a:buFont typeface="Hiragino Sans"/>',
    )
  })

  it("keeps the theme's faces and writes a face's name as XML", () => {
    const theme = '<a:latin typeface="+mn-lt"/><a:ea typeface="+mn-ea"/><a:cs typeface="+mn-cs"/>'
    expect(facesThatExist(theme, 'mac')).toBe(theme)
    expect(facesThatExist('<a:buFont typeface="+mj-lt"/>', 'mac')).toBe(
      '<a:buFont typeface="+mj-lt"/>',
    )
    const out = facesThatExist(LIBRARY_RUN('Fish &amp; Chips'), 'mac')
    expect(slotOf(out, 'latin')?.[1]).toBe('Fish &amp; Chips')
  })

  it('writes the same faces when run again', () => {
    for (const platform of ['mac', 'windows', 'other'] as const) {
      const once = facesThatExist(LIBRARY_RUN('Noto Sans CJK JP'), platform)
      expect(facesThatExist(once, platform)).toBe(once)
    }
  })

  it('knows the computer from the browser', () => {
    expect(officePlatform({ platform: 'MacIntel' })).toBe('mac')
    expect(officePlatform({ platform: 'Win32' })).toBe('windows')
    expect(officePlatform({ platform: 'Linux x86_64' })).toBe('other')
    expect(officePlatform({ platform: '', userAgent: 'Mozilla/5.0 (iPad; CPU OS 18_0)' })).toBe(
      'mac',
    )
    expect(officePlatform({})).toBe('other')
    // jsdom calls itself darwin, which is no Windows.
    expect(officePlatform({ platform: '', userAgent: 'Mozilla/5.0 (darwin) jsdom/30' })).toBe(
      'other',
    )
  })
})

const run = (text: string, more: Partial<Paragraph['runs'][number]> = {}) => ({ text, ...more })

function frame(paragraphs: Paragraph[]): Frame {
  return { x: 100, y: 100, w: 1200, h: 400, r: 0, paragraphs, pictures: [] }
}

async function exported(platform: OfficePlatform) {
  const paragraphs: Paragraph[] = [
    { runs: [run('日本語の文')], fontSize: 32, spaceBefore: 0, level: 0, face: 'Noto Sans CJK JP' },
    {
      runs: [run('Latin text')],
      fontSize: 32,
      spaceBefore: 0,
      level: 0,
      face: 'Noto Sans CJK JP',
    },
    { runs: [run('コードと code', { code: true })], fontSize: 24, spaceBefore: 0, level: 0 },
    { runs: [run('見出し')], fontSize: 32, spaceBefore: 0, level: 0, face: 'Georgia' },
  ]
  const blob = await buildPptx(
    [{ images: [], notes: '', frames: [frame(paragraphs)] }],
    PAGE,
    '',
    undefined,
    undefined,
    platform,
  )
  const zip = await JSZip.loadAsync(await blob.arrayBuffer())
  const slide = (await zip.file('ppt/slides/slide1.xml')?.async('string')) ?? ''
  return { zip, slide, size: blob.size }
}

/** The run that holds `text`, from its settings to its text. */
const runOf = (slide: string, text: string) =>
  new RegExp(`<a:rPr\\b(?:(?!<a:rPr\\b).)*?<a:t>${text}</a:t>`, 's').exec(slide)?.[0] ?? ''

describe('EXP-002: a written file names faces the computer has', () => {
  it('sets Japanese and Latin runs in the Mac’s faces, Japanese marked Japanese', async () => {
    const { slide } = await exported('mac')
    for (const text of ['日本語の文', 'Latin text']) {
      const settings = runOf(slide, text)
      expect(slotOf(settings, 'latin')?.slice(1), text).toEqual(['Hiragino Sans', '34', '-128'])
      expect(slotOf(settings, 'ea')?.slice(1), text).toEqual(['Hiragino Sans', '34', '-128'])
    }
    const code = runOf(slide, 'コードと code')
    expect(slotOf(code, 'latin')?.slice(1)).toEqual(['Menlo', '49', '0'])
    expect(slotOf(code, 'ea')?.slice(1)).toEqual(['Hiragino Sans', '34', '-128'])
    const heading = runOf(slide, '見出し')
    expect(slotOf(heading, 'latin')?.slice(1)).toEqual(['Georgia', '34', '0'])
    expect(slotOf(heading, 'ea')?.slice(1)).toEqual(['Hiragino Sans', '34', '-128'])
    // No slot is left in a face the Mac does not have, nor marked Chinese.
    expect(slide).not.toContain('Noto Sans')
    expect(slide).not.toMatch(/charset="-12[02]"/)
  })

  it('sets them in Windows’ faces on Windows', async () => {
    const { slide } = await exported('windows')
    expect(slotOf(runOf(slide, '日本語の文'), 'ea')?.slice(1)).toEqual(['Yu Gothic', '34', '-128'])
    expect(slotOf(runOf(slide, 'コードと code'), 'latin')?.[1]).toBe('Consolas')
  })

  it('carries no font files, and names faces in no more room than the library did', async () => {
    const mac = await exported('mac')
    const other = await exported('other')
    for (const { zip } of [mac, other]) {
      expect(Object.keys(zip.files).filter((name) => /fonts\/|\.fntdata$/.test(name))).toEqual([])
      const presentation = (await zip.file('ppt/presentation.xml')?.async('string')) ?? ''
      expect(presentation).not.toContain('embeddedFont')
    }
    // Naming faces costs the file nothing: each run names two slots instead of three.
    expect(mac.slide).not.toContain('<a:cs typeface="Hiragino')
    expect(mac.slide.length).toBeLessThan(other.slide.length)
    expect(mac.size).toBeLessThan(other.size + 512)
    expect(mac.size).toBeLessThan(64 * 1024)
  })
})
