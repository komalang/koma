import type { Page } from 'playwright'

/**
 * Pictures of the printed pages, each at the page's own size in logical pixels, or zoomed out to
 * at most `width` pixels, as for a package cover (KDOC-013). `pages` counts from 1; all of them
 * when absent.
 */
export async function pagePictures(
  page: Page,
  pages: readonly number[] | undefined,
  width: number | undefined,
): Promise<{ pictures: { page: number; png: Uint8Array }[]; count: number }> {
  const slides = page.locator('.print-deck .slide')
  let box = await slides.first().boundingBox()
  if (box && width && box.width > width) {
    await page.evaluate(
      (zoom) => {
        const deck = document.querySelector<HTMLElement>('.print-deck')
        if (deck) deck.style.zoom = String(zoom)
      },
      (width - 0.5) / box.width,
    )
    box = await slides.first().boundingBox()
  }
  if (box)
    await page.setViewportSize({ width: Math.ceil(box.width), height: Math.ceil(box.height) })
  const count = await slides.count()
  const pictures: { page: number; png: Uint8Array }[] = []
  for (let n = 1; n <= count; n++)
    if (!pages || pages.includes(n))
      pictures.push({ page: n, png: await slides.nth(n - 1).screenshot() })
  return { pictures, count }
}
