/** Logical pixels are CSS pixels: 96 to the inch (PAGE-002). */
const PX_PER_INCH = 96
/** PowerPoint's unit: 914400 to the inch, so 9525 to a logical pixel. */
const EMU_PER_INCH = 914_400

export const pxToInches = (px: number) => px / PX_PER_INCH
export const pxToEmu = (px: number) => Math.round((px * EMU_PER_INCH) / PX_PER_INCH)
/** Type sizes: a CSS pixel is 3/4 of a point. */
export const pxToPoints = (px: number) => (px * 72) / PX_PER_INCH
