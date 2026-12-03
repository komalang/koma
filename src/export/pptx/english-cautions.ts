import type { CautionKey, Say } from './pptx-cautions'

/** The command line's English cautions; KomaDocs' English messages say the same. */
export const ENGLISH_CAUTIONS: Readonly<Record<CautionKey, string>> = {
  pptxUnheldEnd: 'In PowerPoint, 1 line end is not attached to an element ({where}).',
  pptxUnheldEnds: 'In PowerPoint, {count} line ends are not attached to an element ({where}).',
  pptxPlainFormula:
    'In PowerPoint, 1 formula in text is written as plain text, not as drawn ({where}).',
  pptxPlainFormulas:
    'In PowerPoint, {count} formulas in text are written as plain text, not as drawn ({where}).',
  exportMissingAlt:
    '1 image has no alternative text, so screen readers cannot describe it ({where}).',
  exportMissingAlts:
    '{count} images have no alternative text, so screen readers cannot describe them ({where}).',
  pptxOmittedChart: 'In PowerPoint, 1 chart with no values to draw is left out ({where}).',
  pptxOmittedCharts: 'In PowerPoint, {count} charts with no values to draw are left out ({where}).',
  pptxFlowColumns:
    'In PowerPoint, text columns are written as separate boxes where they are drawn; edited text does not flow on into the next column ({where}).',
  pptxUnheldPage: 'slide {pages}',
  pptxUnheldPages: 'slides {pages}',
  pptxUnheldPagesSeparator: ', ',
}

/** `say` in English, filling `{name}` markers as the interface's messages do. */
export const sayEnglish: Say = (key, values) =>
  ENGLISH_CAUTIONS[key].replace(/\{(\w+)\}/g, (marker, name: string) =>
    values && Object.hasOwn(values, name) ? String(values[name]) : marker,
  )
