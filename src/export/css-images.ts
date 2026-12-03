import * as css from 'css-tree'
import { applyChanges } from '../core/lang/format'
import { documentStyles, styleUrls } from '../render/styles/css-images'
import { fileData } from './files'

/** Portable output must contain bytes, never a session-owned blob or a broken placeholder. */
export async function inlineCssImages(root: ParentNode, signal?: AbortSignal): Promise<void> {
  const data = new Map<string, string>()
  for (const style of documentStyles(root)) {
    const source = style.textContent ?? ''
    const urls = styleUrls(source)
    for (const url of urls)
      if (!data.has(url.value)) {
        const value = await fileData(url.value, signal)
        if (!value) throw Error('A document/page CSS image could not be embedded')
        data.set(url.value, value)
      }
    style.textContent = applyChanges(
      source,
      urls.map((url) => ({
        from: url.from,
        to: url.to,
        insert: css.generate({ type: 'Url', value: data.get(url.value) as string }),
      })),
    )
  }
}
