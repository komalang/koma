import { shareOf } from '../../parser/value-kinds'

/**
 * A figure's `crop` (LANG-004, 7m): how much of its picture is cut off at the top, right, bottom
 * and left, as shares of the picture, in the order and with the shortening CSS `inset()` has:
 * `crop="10%"` cuts each side, `crop="10% 20%"` top and bottom then left and right, three values
 * top, sides, bottom. Each value is a percentage, or 0; what is left must not be empty.
 */
export interface Crop {
  top: number
  right: number
  bottom: number
  left: number
}

/** The crop `value` writes, in shares of 1, or undefined when it is not one. */
export function readCrop(value: string | undefined): Crop | undefined {
  if (value === undefined) return undefined
  const parts = value.trim().split(/\s+/)
  if (parts.length < 1 || parts.length > 4 || parts[0] === '') return undefined
  const shares: number[] = []
  for (const part of parts) {
    const share = shareOf(part)
    if (share === undefined) return undefined
    shares.push(share)
  }
  const [top = 0, right = top, bottom = top, left = right] = shares
  if (top + bottom >= 1 || left + right >= 1) return undefined
  return { top, right, bottom, left }
}

/** A crop written back, as shares of 100 with at most two decimals, in the full four-value form. */
export function writeCrop(crop: Crop): string {
  const share = (n: number) => {
    const rounded = Math.round(n * 10000) / 100
    return rounded === 0 ? '0' : `${rounded}%`
  }
  return [crop.top, crop.right, crop.bottom, crop.left].map(share).join(' ')
}

/** Whether a crop cuts nothing. */
export const uncut = (crop: Crop) => !crop.top && !crop.right && !crop.bottom && !crop.left
