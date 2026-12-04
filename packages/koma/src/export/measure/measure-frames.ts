import { alignOf } from '../../render/fit'
import { GLYPH_SHIFT_VARIABLE, glyphShiftOf } from '../../render/text/glyph-centre'
import { glyphInsets } from '../../render/text/glyph-metrics'
import { type BoxLook, boxLookOf } from '../look'
import { entranceTimingOf } from '../measure-motion'
import { columnParts } from '../nested-columns'
import { paragraphsOf, tablesOf } from '../paragraphs'
import { horizontalRulesOf, panelsOf } from './frame-panels'
import { connectorOf, curveShapeOf } from './measure-lines'
import { drawnPictures } from './measure-pictures'
import { type Place, placeIn, placeOf } from './measure-place'
import type { Frame } from './measure-types'

/** Keep nested content independently editable in its measured page coordinates. */
export function frameTree(
  root: HTMLElement,
  section: HTMLElement,
  page: number,
  box = false,
): Frame[] {
  const parts = columnParts(root, page)
  if (!parts)
    return [
      captioned(
        root,
        glyphCentred(
          root,
          anchored(root, box ? boxFrameOf(root) : frameOf(root, placeIn(root, section))),
        ),
      ),
    ]
  return parts.map(({ element, decoration, flowColumn }) => {
    const place = element === root && box ? placeOf(root) : placeIn(element, section)
    const entrance = entranceTimingOf(element)
    const frame = decoration
      ? { ...place, paragraphs: [], pictures: [], ...(entrance ? { entrance } : {}) }
      : frameOf(element, place)
    return captioned(
      element,
      glyphCentred(
        element,
        anchored(element, {
          ...frame,
          look: partLookOf(element),
          ...(flowColumn ? { flowColumn } : {}),
        }),
      ),
    )
  })
}

/**
 * A part's look. A list's own left padding is where its items are set in, which each item's
 * indent already measures from the list's edge (EXP-002), so it is not set in again.
 */
function partLookOf(element: HTMLElement): BoxLook {
  const look = boxLookOf(element)
  if (!element.matches('ul, ol') || !look.inset) return look
  const { inset, ...rest } = look
  return inset.right > 0 ? { ...rest, inset: { left: 0, right: inset.right } } : rest
}

/**
 * A figure's text is its caption, drawn under its picture (LANG-004): its text box starts where
 * the caption does, not at the figure's top with the picture's height as space above it, so the
 * caption stays under the picture however a reader of the file treats a first paragraph's space
 * above, and the text box does not lie over the picture. The figure's own shape, if it draws
 * one, keeps the whole frame. A turned figure keeps its text box whole, turned with it. So does
 * text that follows a table or a display formula in its frame (EXP-002): LibreOffice drops a
 * first paragraph's space above, which put such text over the table.
 */
export function captioned(element: HTMLElement, frame: Frame): Frame {
  const [first, ...rest] = frame.paragraphs
  if (
    (element.dataset.tag !== 'figure' && !frame.pictures.length && !frame.tables?.length) ||
    !first ||
    !(first.spaceBefore > 0) ||
    frame.r !== 0 ||
    frame.anchor ||
    frame.look?.middle ||
    frame.look?.marker ||
    frame.panels?.length ||
    frame.rules?.length
  )
    return frame
  const textTop = Math.min(first.spaceBefore, frame.h)
  return {
    ...frame,
    textTop,
    paragraphs: [{ ...first, spaceBefore: first.spaceBefore - textTop }, ...rest],
  }
}

/**
 * A column or the body frame whose `align-content` centres or ends its content holds its text
 * that way in PowerPoint too: the frame is anchored so, and its first paragraph starts with no
 * space above, which PowerPoint's anchor gives instead (LANG-023). A frame holding pictures,
 * tables or rules beside its text keeps the places measured, so they stay together.
 */
function anchored(element: HTMLElement, frame: Frame): Frame {
  if (frame.anchor || !['col', 'main'].includes(element.dataset.tag ?? '')) return frame
  const align = alignOf(getComputedStyle(element).alignContent)
  const textOnly =
    frame.paragraphs.length > 0 &&
    frame.pictures.length === 0 &&
    !frame.tables?.length &&
    !frame.panels?.length &&
    !frame.rules?.length
  if (!align || !textOnly) return frame
  const [first, ...rest] = frame.paragraphs
  return {
    ...frame,
    anchor: align === 'center' ? 'middle' : 'bottom',
    paragraphs: first ? [{ ...first, spaceBefore: 0 }, ...rest] : frame.paragraphs,
  }
}

/**
 * A frame that centres text alone by its glyphs (RND-016) holds it in PowerPoint's middle, its
 * insets its border and padding, apart by twice the shift drawn, so the glyphs' middle is where
 * the screen draws it. Its first paragraph starts with no space above, which the anchor gives.
 */
function glyphCentred(element: HTMLElement, frame: Frame): Frame {
  const shift = glyphShiftOf(element)
  const [first, ...rest] = frame.paragraphs
  if (shift === undefined || !first || frame.pictures.length > 0 || frame.tables?.length)
    return frame
  const style = getComputedStyle(element)
  const edge = (side: 'Top' | 'Bottom') =>
    (Number.parseFloat(style[`padding${side}`]) || 0) +
    (style[`border${side}Style`] === 'none'
      ? 0
      : Number.parseFloat(style[`border${side}Width`]) || 0)
  return {
    ...frame,
    anchor: 'middle',
    glyph: glyphInsets(edge('Top'), edge('Bottom'), shift),
    paragraphs: [{ ...first, spaceBefore: 0 }, ...rest],
  }
}

/** A box as a frame, with its look, and a line as the connector it is (EXP-002, INS-010). */
function boxFrameOf(box: HTMLElement): Frame {
  const place = placeOf(box)
  const frame: Frame = { ...frameOf(box, place), look: boxLookOf(box) }
  // A footer in the footer band keeps its text at its bottom (THM-024).
  if (box.parentElement?.matches('.koma-page-footer > .koma-footer-group')) frame.anchor = 'bottom'
  if (box.dataset.komaId) frame.name = box.dataset.komaId
  const curve = curveShapeOf(box, place)
  const entrance = frame.entrance ? { entrance: frame.entrance } : {}
  if (curve) return { ...place, paragraphs: [], pictures: [], curve, ...entrance }
  const connector = connectorOf(box, place)
  if (connector) {
    const labelEl = box.querySelector<HTMLElement>(':scope > .line-label')
    if (labelEl) {
      const labelPlace = placeOf(labelEl)
      const labelFrame = frameOf(labelEl, labelPlace)
      if (labelFrame.paragraphs.length) {
        connector.label = {
          x: labelPlace.x,
          y: labelPlace.y,
          w: labelPlace.w,
          h: labelPlace.h,
          paragraphs: labelFrame.paragraphs,
        }
      }
    }
    return {
      ...place,
      w: 0,
      h: 0,
      paragraphs: [],
      pictures: [],
      ...(frame.name ? { name: frame.name } : {}),
      connector,
      ...entrance,
    }
  }
  return frame
}

export function frameOf(element: HTMLElement, frame: Place): Frame {
  // Measured unturned; pictures are turned back with the frame below. Its text is measured where
  // it is laid out, not moved to centre its glyphs, which PowerPoint's insets do (RND-016).
  const transform = element.style.transform
  element.style.transform = 'none'
  const shifted = glyphShiftOf(element) !== undefined
  const shift = element.style.getPropertyValue(GLYPH_SHIFT_VARIABLE)
  if (shifted) element.style.setProperty(GLYPH_SHIFT_VARIABLE, '0px')
  try {
    const tables = tablesOf(element)
    const panels = panelsOf(element)
    const rules = horizontalRulesOf(element)
    const entrance = entranceTimingOf(element)
    return {
      ...frame,
      ...(entrance ? { entrance } : {}),
      ...(panels.length > 0 ? { panels } : {}),
      ...(rules.length > 0 ? { rules } : {}),
      paragraphs: paragraphsOf(element),
      pictures: drawnPictures(element, frame),
      ...(tables.length > 0 ? { tables } : {}),
    }
  } finally {
    element.style.transform = transform
    if (shifted) element.style.setProperty(GLYPH_SHIFT_VARIABLE, shift)
  }
}
