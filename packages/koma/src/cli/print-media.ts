import type { Page } from 'playwright'

/**
 * Puts the page in print media and waits until its fonts are in again. Chromium rebuilds every
 * `@font-face` when the media changes, so faces that were loaded load once more; a PDF or picture
 * taken before they are in draws the computer's fallback font (EXP-001, CLI-007).
 */
export async function toPrintMedia(page: Page): Promise<void> {
  await page.emulateMedia({ media: 'print' })
  await page.evaluate(async () => {
    // Laying the page out asks for the faces its text uses under print media.
    document.body.getBoundingClientRect()
    await document.fonts.ready
  })
}
