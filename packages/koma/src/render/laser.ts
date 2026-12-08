/**
 * The laser pointer while presenting (PRS-007): one red dot over the slide, its size a share of
 * the slide's height so it reads alike on a laptop and on a projector. Presenting, the presenter
 * view and the exported HTML player all draw it from here, so its look changes in this one place.
 * The red is not the KomaDocs vermilion, which belongs to the logo alone (BRD-003).
 */
export const LASER = {
  /** The dot's red. */
  colour: '#ff3b30',
  /** Its diameter, as a share of the slide's drawn height. */
  share: 0.013,
  /** The smallest diameter, in CSS pixels, for a slide drawn very small. */
  least: 6,
} as const

/** The dot's diameter, in CSS pixels, over a slide drawn `slideHeight` pixels tall. */
export const laserSize = (slideHeight: number) => Math.max(LASER.least, slideHeight * LASER.share)

/**
 * The dot's rules for `selector`: a hot optical core with red scattering, so it reads as projected
 * light on both dark and light slides without a sticker-like border. It never moves of itself and
 * never takes a click. Its size is `--laser-size`, set where it is drawn.
 */
export const laserCss = (selector: string) => `${selector} {
  position: fixed;
  z-index: 3;
  width: var(--laser-size, 18px);
  height: var(--laser-size, 18px);
  box-sizing: border-box;
  border-radius: 50%;
  background: radial-gradient(circle,
    rgb(255 255 255 / 1) 0%,
    rgb(255 200 196 / 0.98) 28%,
    #eb1010 58%,
    ${LASER.colour} 72%,
    rgb(220 12 12 / 0.65) 85%,
    rgb(220 12 12 / 0) 100%);
  box-shadow:
    0 0 calc(var(--laser-size) * 0.27) calc(var(--laser-size) * 0.08) rgb(245 18 18 / 0.9),
    0 0 calc(var(--laser-size) * 0.72) calc(var(--laser-size) * 0.18) rgb(255 36 30 / 0.42),
    0 0 calc(var(--laser-size) * 1.35) calc(var(--laser-size) * 0.27) rgb(255 48 40 / 0.16);
  transform: translate(-50%, -50%);
  pointer-events: none;
}
${selector}[hidden] {
  display: none;
}`
