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
  share: 0.024,
  /** The smallest diameter, in CSS pixels, for a slide drawn very small. */
  least: 6,
} as const

/** The dot's diameter, in CSS pixels, over a slide drawn `slideHeight` pixels tall. */
export const laserSize = (slideHeight: number) => Math.max(LASER.least, slideHeight * LASER.share)

/**
 * The dot's rules for `selector`: filled with the red to its centre, a thin white edge outside it,
 * a still glow reaching about twice its diameter and a faint shadow, so it shows on light slides,
 * dark ones, photographs and charts alike. It never moves of itself and never takes a click. Its
 * size is `--laser-size`, set where it is drawn.
 */
export const laserCss = (selector: string) => `${selector} {
  position: fixed;
  z-index: 3;
  width: var(--laser-size, 26px);
  height: var(--laser-size, 26px);
  box-sizing: border-box;
  border-radius: 50%;
  background: ${LASER.colour};
  box-shadow:
    0 0 0 max(1px, calc(var(--laser-size, 26px) * 0.08)) rgb(255 255 255 / 0.95),
    0 0 calc(var(--laser-size, 26px) * 0.4) calc(var(--laser-size, 26px) * 0.2) rgb(255 59 48 / 0.45),
    0 1px 3px rgb(0 0 0 / 0.45);
  transform: translate(-50%, -50%);
  pointer-events: none;
}
${selector}[hidden] {
  display: none;
}`
