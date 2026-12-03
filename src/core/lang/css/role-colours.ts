/** Colour roles shared by CSS compilation, inline styles and drawing (THM-026, THM-027). */
const COLOUR_ROLES = ['primary', 'secondary'] as const
export type ColourRole = (typeof COLOUR_ROLES)[number]

export const ROLE_PROPERTIES: ReadonlySet<string> = new Set(
  COLOUR_ROLES.flatMap((role) => [`--koma-${role}`, `--koma-on-${role}`]),
)

/** CSS marks where a role or its foreground is set, apart from an inherited value. */
export function localRoleProperty(property: string): string | undefined {
  return ROLE_PROPERTIES.has(property) ? `--_koma-${property.slice(7)}-local` : undefined
}

export type Rgb = readonly [number, number, number]
export const WHITE: Rgb = [255, 255, 255]

const linear = (channel: number) => {
  const value = Math.min(255, Math.max(0, channel)) / 255
  return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4
}

const luminance = ([r, g, b]: Rgb) => 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b)

export function onRole(background: Rgb, body: Rgb): { white: boolean; ratio: number } {
  const fill = luminance(background)
  const ink = luminance(body)
  const bodyRatio = (Math.max(ink, fill) + 0.05) / (Math.min(ink, fill) + 0.05)
  const whiteRatio = 1.05 / (fill + 0.05)
  return { white: whiteRatio >= bodyRatio, ratio: Math.max(whiteRatio, bodyRatio) }
}
