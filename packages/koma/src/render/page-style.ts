import { documentType, type PageSize } from '../core/model/page'

/**
 * The inline style of anything drawn at a page's own size and scaled to fit:
 * a slide (`--page-width`, `--page-height` size it, see `slide.css`) or a
 * layer laid over one. Without a scale, the stylesheet scales it, as a list of
 * pages does from one value on the list (RND-013).
 */
function pageStyle(page: PageSize, scale: number | undefined): Record<string, string> {
  const size = { '--page-width': `${page.width}px`, '--page-height': `${page.height}px` }
  return scale === undefined
    ? size
    : { ...size, transform: `scale(${scale})`, 'transform-origin': '0 0' }
}

/**
 * The attributes of anything drawn as a page: its style at `scale`, with
 * `extra` style on top, and its kind, which picks the theme's values for it
 * (PAGE-004).
 */
export const pageFrame = (
  page: PageSize,
  scale: number | undefined,
  extra: Record<string, string> = {},
) => ({
  'data-document-type': documentType(page),
  style: { ...pageStyle(page, scale), ...extra },
})
