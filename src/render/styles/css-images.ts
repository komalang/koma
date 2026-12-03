import * as css from 'css-tree'

export interface StyleUrl {
  readonly value: string
  readonly from: number
  readonly to: number
}

/** The compiled document sheets: only these checked, capability-resolved styles carry images. */
export function documentStyles(root: ParentNode): HTMLStyleElement[] {
  return [...root.querySelectorAll<HTMLStyleElement>('style[data-koma-styles]')]
}

/** Every `url()` in one compiled sheet, with its range in the sheet's text. */
export function styleUrls(source: string): StyleUrl[] {
  const urls: StyleUrl[] = []
  css.walk(css.parse(source, { positions: true }), (node) => {
    if (node.type === 'Url' && node.loc)
      urls.push({ value: node.value, from: node.loc.start.offset, to: node.loc.end.offset })
  })
  return urls
}

/** Only checked, capability-resolved document sheets participate in this barrier. */
export function cssImageUrls(root: ParentNode): string[] {
  const urls = new Set<string>()
  for (const style of documentStyles(root))
    for (const url of styleUrls(style.textContent ?? '')) urls.add(url.value)
  return [...urls]
}
export async function requireCssImages(root: ParentNode): Promise<void> {
  await Promise.all(
    cssImageUrls(root).map(async (url) => {
      const image = new Image()
      image.src = url
      try {
        await image.decode()
      } catch {
        throw Error('A document/page CSS image could not be decoded')
      }
    }),
  )
}
