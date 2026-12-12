/**
 * Raw HTML written in the Markdown, made safe to draw (RND-002, ADR-0008).
 *
 * Each piece is sanitised on its own (one paragraph, heading, table cell or
 * HTML block), so an unclosed tag is closed inside it and cannot swallow the
 * rest of the slide. Typeset math inside the piece is trusted output that the
 * sanitiser would strip, so it waits in a placeholder element and is put back
 * into the sanitised DOM afterwards.
 */
import DOMPurify from 'dompurify'
import type { RenderContext } from './context'
import { escapeHtml, imageSource, safeUrl } from './html'

const SLOT = 'koma-slot'

const FORBID_TAGS = [
  'style',
  'link',
  'meta',
  'base',
  'template',
  'form',
  'input',
  'button',
  'textarea',
  'select',
  'option',
]

/** URLs that pass: http, https, mailto and anything without a scheme (as in `safeUrl`). */
const ALLOWED_URI_REGEXP = /^(?:(?:https?|mailto):|[^a-z]|[a-z+.-]+(?:[^a-z+.\-:]|$))/i

/** A placeholder for trusted HTML, to be restored by `sanitizeHtml`. */
export function slot(slots: string[], html: string): string {
  slots.push(html)
  return `<${SLOT} data-slot="${slots.length - 1}"></${SLOT}>`
}

/**
 * `html` with everything that could run script or reach outside the slide
 * removed, and its placeholders replaced by `slots`. Inline HTML also loses
 * its `style`, so its look comes from classes and the theme (FMT-019). Without
 * a DOM to parse with, the HTML is shown as text instead: safe, if not pretty.
 */
export function sanitizeHtml(
  html: string,
  cx: Pick<RenderContext, 'base' | 'images'>,
  slots: readonly string[] = [],
  inline = false,
): string {
  if (!DOMPurify.isSupported) return escapeHtml(html)
  const fragment = DOMPurify.sanitize(html, {
    USE_PROFILES: { html: true },
    ADD_TAGS: [SLOT],
    FORBID_TAGS,
    FORBID_ATTR: inline ? ['style'] : [],
    ALLOWED_URI_REGEXP,
    RETURN_DOM_FRAGMENT: true,
  })
  // What cannot be sanitized is not shown.
  if (!fragment) return ''
  for (const element of fragment.querySelectorAll('[href], [src]')) {
    for (const name of ['href', 'src']) {
      const value = element.getAttribute(name)
      if (value === null) continue
      const url = name === 'src' ? imageSource(value, cx) : safeUrl(value)
      if (url === null) element.removeAttribute(name)
      else element.setAttribute(name, url)
    }
  }
  for (const element of fragment.querySelectorAll(SLOT)) {
    const template = element.ownerDocument.createElement('template')
    template.innerHTML = slots[Number(element.getAttribute('data-slot'))] ?? ''
    element.replaceWith(template.content)
  }
  const holder = fragment.ownerDocument.createElement('div')
  holder.append(fragment)
  return holder.innerHTML
}
