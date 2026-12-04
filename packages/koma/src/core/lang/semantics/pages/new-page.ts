/**
 * The source of a newly authored page (SLD-001, LANG-005, LANG-010): its `+++` line, its layout
 * when it is not the one the page would take anyway, and its empty slots. Pure text, so the
 * language side writes new pages without the app's editing layer (ADR language-boundary).
 */

import { bodySource } from '../../parser/body-source.mjs'
import { builtinKomaTag, isCustomKomaTagName, type KomaTagDeclarations } from '../koma-tags'
import { DEFAULT_PAGE_LAYOUT, slotsForPageLayout } from '../slot-placement'

/** The fields a new page starts with: those of its layout's heading, none on a layout without them. */
const startingSlots = (pageLayout: string) =>
  (pageLayout === 'cover' ? ['title', 'subtitle'] : ['title']).filter((slot) =>
    slotsForPageLayout(pageLayout).includes(slot),
  )

/**
 * A body split into two equal regions, as a page made from "Title and Body (2 Columns)" starts (LYT-015, INS-009): `tag` is `col` or `row`, `text` the placeholder line each
 * region holds.
 */
export interface PageSplit {
  tag: 'col' | 'row'
  text: string
}

/** The body of a split page: two equal `[col]` or `[row]`, each holding `text` (LANG-023). */
export const splitBody = ({ tag, text }: PageSplit, eol: string): string =>
  bodySource([0, 1].map(() => `  [${tag}:${eol}    ${text}${eol}  ]${eol}`).join(''), eol)

/** Shared source of a newly authored page, including its explicit empty body where offered. */
export function pageSource(
  pageLayout = DEFAULT_PAGE_LAYOUT,
  inherited = DEFAULT_PAGE_LAYOUT,
  eol = '\n',
  declaredSlots?: readonly string[],
  tags: KomaTagDeclarations = {},
  split?: PageSplit,
): string {
  const emptyBody = () =>
    split
      ? splitBody(split, eol)
      : bodySource(pageLayout === 'outline' ? `  1. ${eol}  2. ${eol}  3. ${eol}` : `  ${eol}`, eol)
  // One empty line follows the marker, then the page's own settings (LANG-019); written
  // content follows one empty line after the marker or the settings.
  const header =
    pageLayout === inherited
      ? `+++${eol}`
      : `+++${eol}${eol}---${eol}layout: ${pageLayout}${eol}---${eol}`
  const page = (content: string) =>
    content ? `${header}${eol}${content}` : `${header}${pageLayout === inherited ? eol : ''}`
  // Match the content layout preview, while explicit theme declarations remain authoritative.
  const initialSlots =
    declaredSlots ??
    (pageLayout === DEFAULT_PAGE_LAYOUT ? slotsForPageLayout(pageLayout) : undefined)
  if (initialSlots !== undefined) {
    const fields = [...new Set(initialSlots)]
      .map((slot) => {
        if (!/^[\p{L}_][\p{L}\p{N}_-]*$/u.test(slot) || slot === 'notes')
          throw new RangeError('Invalid Koma layout slot name')
        const tag =
          builtinKomaTag(slot) || (isCustomKomaTagName(slot) && Object.hasOwn(tags, slot))
            ? slot
            : `box slot=${slot}`
        return `${slot === 'main' ? emptyBody() : `[${tag}:]`}${eol}`
      })
      .join('')
    return page(fields)
  }
  const slots = startingSlots(pageLayout)
    .map((slot) => `[${slot}:]${eol}`)
    .join('')
  const body = slotsForPageLayout(pageLayout).includes('main') ? `${emptyBody()}${eol}` : ''
  return page(`${slots}${body}`)
}
