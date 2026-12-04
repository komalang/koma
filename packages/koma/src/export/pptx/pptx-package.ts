import { chartPartAsDrawn } from './pptx-chart'
import { type SlideConnectors, withConnectors } from './pptx-connectors'
import { facesThatExist, type OfficePlatform } from './pptx-fonts'
import { type SlideMotion, withSlideMotion } from './pptx-motion'
import { type NoteRun, stylePptxNotes } from './pptx-notes'
import { type PptxPalette, withThemePalette } from './pptx-palette'
import { DECORATIVE } from './pptx-pictures'
import { DISC_MARK, HANG_MARK } from './pptx-text'

/**
 * The file with each paragraph's settings once, at its start, as the file format allows: the
 * library writes them again before each run of a paragraph, which PowerPoint offers to repair.
 */
export async function oneSettingsEach(
  file: ArrayBuffer,
  connectors: readonly SlideConnectors[],
  numberLines: readonly (number | undefined)[],
  layoutConnectors: ReadonlyMap<number, SlideConnectors> = new Map(),
  platform: OfficePlatform = 'other',
  motion: readonly SlideMotion[] = [],
  palette?: PptxPalette,
  notes: readonly (readonly NoteRun[] | undefined)[] = [],
): Promise<Blob> {
  const { default: JSZip } = await import('jszip')
  const zip = await JSZip.loadAsync(file)
  if (palette) {
    for (const name of Object.keys(zip.files).filter((path) =>
      /^ppt\/theme\/theme\d+\.xml$/u.test(path),
    )) {
      const xml = await zip.file(name)?.async('string')
      if (xml !== undefined) zip.file(name, withThemePalette(xml, palette))
    }
  }
  // The slide layouts the theme's decorations are drawn on (THM-016), written as slides are.
  for (const [index, lines] of layoutConnectors) {
    const name = `ppt/slideLayouts/slideLayout${index}.xml`
    const xml = await zip.file(name)?.async('string')
    if (xml !== undefined)
      zip.file(
        name,
        hangsWithoutMarks(
          numbersInTheirText(picturesSaidAsWritten(firstSettingsOnly(withConnectors(xml, lines)))),
        ),
      )
  }
  for (const name of Object.keys(zip.files).filter((path) =>
    /^ppt\/slides\/slide\d+\.xml$/.test(path),
  )) {
    const content = await zip.file(name)?.async('string')
    const index = Number(/(\d+)\.xml$/.exec(name)?.[1]) - 1
    const xml = content === undefined ? undefined : withSlideMotion(content, motion[index])
    const lines = connectors[index]
    if (xml !== undefined)
      zip.file(
        name,
        hangsWithoutMarks(
          numbersInTheirText(
            slideNumberAsDrawn(
              picturesSaidAsWritten(firstSettingsOnly(lines ? withConnectors(xml, lines) : xml)),
              numberLines[index],
            ),
          ),
        ),
      )
  }
  for (const [index, runs] of notes.entries()) {
    if (!runs) continue
    const name = `ppt/notesSlides/notesSlide${index + 1}.xml`
    const xml = await zip.file(name)?.async('string')
    if (xml !== undefined) zip.file(name, stylePptxNotes(xml, runs))
  }
  // Each chart part as PowerPoint reads it without repair (CHT-004).
  for (const name of Object.keys(zip.files).filter((path) =>
    /^ppt\/charts\/chart\d+\.xml$/.test(path),
  )) {
    const xml = await zip.file(name)?.async('string')
    if (xml !== undefined) zip.file(name, chartPartAsDrawn(xml))
  }
  // Each face named as this computer has it, on the slides, their layouts and the master.
  for (const name of Object.keys(zip.files).filter((path) =>
    /^ppt\/(?:slides\/slide|slideLayouts\/slideLayout|slideMasters\/slideMaster)\d+\.xml$/.test(
      path,
    ),
  )) {
    const xml = await zip.file(name)?.async('string')
    if (xml !== undefined) zip.file(name, facesThatExist(xml, platform))
  }
  return zip.generateAsync({
    type: 'blob',
    mimeType: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  })
}

/**
 * `xml` with each picture said as it is written (LANG-025): one whose alt is written empty marked
 * decorative, as PowerPoint marks it; one with none written left with no words, not its file name.
 */
function picturesSaidAsWritten(xml: string): string {
  const decorative =
    '<a:extLst><a:ext uri="{C183D7F6-B498-43B3-948B-1728B52AA6E4}"><adec:decorative xmlns:adec="http://schemas.microsoft.com/office/drawing/2017/decorative" val="1"/></a:ext></a:extLst>'
  return xml.replace(
    /(<p:cNvPr\b[^>]*?) descr="(\uE000(?:no-alt|decorative)\uE000)">(.*?)<\/p:cNvPr>/gs,
    (_whole, open: string, mark: string, inside: string) =>
      `${open}>${inside}${mark === DECORATIVE ? decorative : ''}</p:cNvPr>`,
  )
}

/**
 * `xml` with each numbered item's number in the face of its text, as the slide draws it: the
 * library names the file's heading face (Calibri Light) for every number.
 */
function numbersInTheirText(xml: string): string {
  return xml.replace(/<a:p>.*?<\/a:p>/gs, (paragraph) => {
    const face = /<a:latin typeface="([^"]*)"/.exec(paragraph)?.[1]
    return face
      ? paragraph.replace('<a:buFont typeface="+mj-lt"/>', `<a:buFont typeface="${face}"/>`)
      : paragraph.replace('<a:buFont typeface="+mj-lt"/>', '<a:buFontTx/>')
  })
}

/**
 * `xml` with the slide number's own text in the size, colour, face and weight it is drawn in: the
 * library gives them only as the number box's default, which readers such as LibreOffice pass
 * over for the slide master's, drawing the number smaller than the text beside it, and on one
 * line with the line height of the text beside it, so the two share a baseline.
 */
function slideNumberAsDrawn(xml: string, lineHeight?: number): string {
  const spacing =
    lineHeight === undefined
      ? undefined
      : `<a:lnSpc><a:spcPts val="${Math.round(lineHeight * 100)}"/></a:lnSpc>`
  return xml.replace(
    /(<p:sp>(?:(?!<\/p:sp>).)*?type="sldNum"(?:(?!<\/p:sp>).)*?<a:defRPr ([^>]*)>(.*?)<\/a:defRPr>(?:(?!<\/p:sp>).)*?<a:fld [^>]*type="slidenum">)<a:rPr b="([01])" lang="en-US"\/>/s,
    (_whole, before: string, size: string, look: string, bold: string) =>
      // On one line, as it is drawn: its box is as wide as the number the slide shows.
      `${before
        .replace('<a:bodyPr ', '<a:bodyPr wrap="none" ')
        .replace(/<a:pPr (algn="\w+")\/>/, (pPr, align: string) =>
          spacing ? `<a:pPr ${align}>${spacing}</a:pPr>` : pPr,
        )}<a:rPr lang="en-US" ${size} b="${bold}">${look}</a:rPr>`,
  )
}

/**
 * How large PowerPoint draws a disc's "•", against its text: the page draws the disc a third of
 * the face's ascent across (about 0.39 em in Noto Sans CJK), the face's own "•" is about 0.25 em.
 */
const DISC_SIZE = 150_000

/**
 * `xml` with the bullets given only for a hanging indent drawn as no bullet (LANG-030), and a
 * disc as the "•" drawn as large as the page's dot (EXP-002).
 */
function hangsWithoutMarks(xml: string): string {
  return xml
    .replace(
      new RegExp(`<a:buSzPct val="100000"/><a:buChar char="&#x${HANG_MARK};"/>`, 'g'),
      '<a:buNone/>',
    )
    .replace(
      new RegExp(`<a:buSzPct val="100000"/><a:buChar char="&#x${DISC_MARK};"/>`, 'g'),
      `<a:buSzPct val="${DISC_SIZE}"/><a:buChar char="&#x2022;"/>`,
    )
}

/** `xml` with every paragraph's settings but the ones it starts with taken out. */
function firstSettingsOnly(xml: string): string {
  return xml.replace(/<a:p>(.*?)<\/a:p>/gs, (_whole, inside: string) => {
    const settings = /^(<a:pPr\b[^>]*\/>|<a:pPr\b[^>]*>.*?<\/a:pPr>)/s.exec(inside)?.[0] ?? ''
    const rest = inside
      .slice(settings.length)
      .replace(/<a:pPr\b[^>]*\/>|<a:pPr\b[^>]*>.*?<\/a:pPr>/gs, '')
    return `<a:p>${settings}${rest}</a:p>`
  })
}
