import { CHART_PALETTE } from '../../core/lang/css/chart-palette'
import { WHITE } from '../../core/lang/css/role-colours'
import { escapeHtml } from '../../render/html'
import { paletteReader } from '../../render/styles/role-colours'

const SLOTS = [
  'dk1',
  'lt1',
  'dk2',
  'lt2',
  'accent1',
  'accent2',
  'accent3',
  'accent4',
  'accent5',
  'accent6',
  'hlink',
  'folHlink',
] as const

export interface PptxPalette {
  name: string
  colours: readonly string[]
}

/** Read the palette from the first exported page. Individual objects keep their measured paints. */
export function measurePalette(page: HTMLElement, name: string): PptxPalette | undefined {
  if (typeof CSS === 'undefined') return undefined
  const style = getComputedStyle(page)
  const read = paletteReader(page)
  const paper = read(style.backgroundColor, WHITE) ?? WHITE
  page.style.setProperty('--_koma-role-paper', `rgb(${paper.join(' ')})`)
  const hex = (value: string, fallback: string) =>
    read(value, paper)
      ?.map((part) =>
        Math.round(Math.min(255, Math.max(0, part)))
          .toString(16)
          .padStart(2, '0'),
      )
      .join('')
      .toUpperCase() ?? fallback
  const token = (property: string) => style.getPropertyValue(property).trim()
  const primary = hex(token('--koma-primary'), '2563EB')
  const secondary = hex(token('--koma-secondary'), primary)
  const paperCss = `rgb(${paper.join(' ')})`
  const soft = token('--koma-soft')
  const tint = hex(soft || `color-mix(in srgb, #${primary} 6%, ${paperCss})`, 'FFFFFF')
  return {
    name,
    colours: [
      hex(style.color, '000000'),
      hex(paperCss, 'FFFFFF'),
      hex(token('--koma-muted'), '666666'),
      tint,
      primary,
      secondary,
      ...[3, 4, 5, 6].map((n) => hex(token(`--_koma-chart-${n}`), CHART_PALETTE[n - 1] ?? primary)),
      primary,
      primary,
    ],
  }
}

export function withThemePalette(xml: string, palette: PptxPalette): string {
  const slots = SLOTS.map(
    (slot, index) => `<a:${slot}><a:srgbClr val="${palette.colours[index]}"/></a:${slot}>`,
  ).join('')
  return xml.replace(
    /<a:clrScheme\b[^>]*>[\s\S]*?<\/a:clrScheme>/u,
    () => `<a:clrScheme name="${escapeHtml(palette.name)}">${slots}</a:clrScheme>`,
  )
}
