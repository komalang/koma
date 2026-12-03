/** Where an embed's text comes from, and what can be told from it before drawing (EMB-001). */
import { readPageTransition } from '../core/lang/semantics/elements/motion'
import { readDocumentType, readPageSize } from '../core/lang/semantics/pages/page-size'
import { readText } from '../core/lang/text'
import { pages, text as textOf } from '../core/lang/tree'
import type { Locale } from './words'

/** The sample's text: from `src`, a `<script type="text/koma">` child, or a `<pre>` child. */
export async function sourceOf(element: HTMLElement): Promise<string> {
  const src = element.getAttribute('src')
  if (src) {
    const response = await fetch(new URL(src, document.baseURI))
    if (!response.ok) throw Error(`${src}: ${response.status}`)
    return response.text()
  }
  const script = element.querySelector('script[type="text/koma"]')
  if (script) return dedent(script.textContent ?? '')
  return (element.querySelector('pre')?.textContent ?? element.textContent ?? '').replace(/\n$/, '')
}

/** Inline text loses the indentation it shares with the page's markup. */
export function dedent(text: string): string {
  const lines = text.replace(/^\n/, '').replace(/\s+$/, '').split('\n')
  const indent = Math.min(
    ...lines.filter((line) => line.trim()).map((line) => /^\s*/.exec(line)?.[0].length ?? 0),
  )
  return lines.map((line) => line.slice(Number.isFinite(indent) ? indent : 0)).join('\n')
}

/** The element's language: its own `lang`, else the page's; English unless it is Japanese. */
export function localeOf(element: HTMLElement): Locale {
  const lang = element.closest('[lang]')?.getAttribute('lang') ?? document.documentElement.lang
  return lang?.toLowerCase().startsWith('ja') ? 'ja' : 'en'
}

/** How many pages Koma text has, and their shape, before anything is drawn. */
export function outline(text: string): { pages: number; ratio: number; motion?: true } {
  const read = readText(text)
  const size = readPageSize(read.settings.size ?? '16:9') ?? { width: 16, height: 9 }
  const content = pages(read.tree)
  const kind = readDocumentType(read.settings.type ?? '') ?? 'slide'
  const fallback = readPageTransition(read.settings.transition)
  const motion =
    kind === 'slide' &&
    content.some((page) => {
      const transition = readPageTransition(textOf(page, 'transition')) ?? fallback
      return transition === 'fade' || transition === 'push'
    })
  return {
    pages: Math.max(1, content.length),
    ratio: size.width / size.height,
    ...(motion ? { motion: true } : {}),
  }
}
