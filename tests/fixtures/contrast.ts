/** WCAG 2 relative luminance and contrast ratio, for tests that check colours read. */

/** The red, green and blue of a `#rrggbb` colour, 0 to 255; throws on anything else. */
export function hexChannels(value: string): number[] {
  const m = /^#([0-9a-f]{6})$/i.exec(value)
  if (!m?.[1]) throw new Error(`Not a colour: ${value}`)
  return [0, 2, 4].map((k) => Number.parseInt(m[1]?.slice(k, k + 2) ?? '0', 16))
}

const linear = (c: number) => {
  const v = c / 255
  return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4
}

/** The relative luminance of red, green and blue channels, each 0 to 255. */
function luminance(rgb: readonly number[]): number {
  const [r = 0, g = 0, b = 0] = rgb.map(linear)
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

/** The contrast ratio of two colours, given as channels or as `#rrggbb`: 1 to 21. */
export function contrast(a: readonly number[] | string, b: readonly number[] | string): number {
  const channels = (c: readonly number[] | string) => (typeof c === 'string' ? hexChannels(c) : c)
  const [hi = 0, lo = 0] = [luminance(channels(a)), luminance(channels(b))].sort((x, y) => y - x)
  return (hi + 0.05) / (lo + 0.05)
}
