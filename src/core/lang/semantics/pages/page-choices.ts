/**
 * The choices of the slide layout panel (LYT-015), in the order it shows them: Title and Body,
 * then the same page with its body split into two equal columns (INS-009), then Cover,
 * Outline, Section and Blank, then the other layouts the theme adds (THM-011) in their own order.
 * A split choice is not a layout: it is a Title and Body page whose body holds two `[col]`; switching a page to one wraps its body (`core/edit/page-split.ts`).
 */

import { DEFAULT_PAGE_LAYOUT } from '../slot-placement'
import type { PageSplit } from './new-page'

/** The split choice, by the name the panel gives them; never a layout name (`+`). */
export const SPLIT_CHOICES: Readonly<Record<string, { layout: string; tag: PageSplit['tag'] }>> = {
  'content+cols': { layout: DEFAULT_PAGE_LAYOUT, tag: 'col' },
}

/** The layouts that come first, in this order, when the deck has them. */
const FIRST = ['content', 'content+cols', 'cover', 'outline', 'section', 'blank']

/** Whether `choice` is a split choice rather than a layout. */
export const isSplitChoice = (choice: string): boolean => Object.hasOwn(SPLIT_CHOICES, choice)

/**
 * The panel's choices for the layouts `available` (the built-in ones, then the theme's), both to
 * add a page and to switch one: the split choices when the deck has Title and Body.
 */
export function pageChoices(available: readonly string[]): string[] {
  const has = new Set(available)
  const first = FIRST.filter((name) => has.has(SPLIT_CHOICES[name]?.layout ?? name))
  return [...first, ...available.filter((name) => !first.includes(name))]
}
