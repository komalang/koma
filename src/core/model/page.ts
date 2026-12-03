import type { DocumentType, PageSize } from '../lang/semantics/pages/page-size'

export type { DocumentType, PageSize }

export const documentType = (page: PageSize): DocumentType => page.kind ?? 'slide'

/** The page of every deck for now: a 16:9 slide. */
export const SLIDE_PAGE: PageSize = { width: 1920, height: 1080 }

export interface Size {
  width: number
  height: number
}

export interface Placement {
  scale: number
  /** Offset of the page's top-left corner inside the area, in screen pixels. */
  x: number
  y: number
}

/** The largest scale at which `page` fits the area with `margin` around it, centred (RND-001). */
export function fitPage(area: Size, page: PageSize, margin = 0): Placement {
  const width = Math.max(0, area.width - 2 * margin)
  const height = Math.max(0, area.height - 2 * margin)
  const scale = Math.min(width / page.width, height / page.height)
  return {
    scale,
    x: (area.width - page.width * scale) / 2,
    y: (area.height - page.height * scale) / 2,
  }
}
