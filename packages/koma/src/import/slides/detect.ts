/**
 * Which slide tool's Markdown a text file is written for (IO-016): Marp, Slidev or Quarto's
 * Reveal.js, told apart by frontmatter and directives only, so detecting reads no further than a
 * few patterns. A file that shows none of them is plain Markdown (CLI-004).
 */

export type SlideFormat = 'marp' | 'slidev' | 'quarto'

/** The YAML of a leading `---` pair, as the probe reads it, with the text after it. */
export function splitFrontmatter(text: string): { yaml?: string; body: string } {
  const match = /^﻿?---[ \t]*\r?\n(?:([\s\S]*?)\r?\n)?---[ \t]*(?:\r?\n|$)/.exec(text)
  if (!match) return { body: text.replace(/^﻿/, '') }
  return { yaml: match[1] ?? '', body: text.slice(match[0].length) }
}

/** Whether YAML has `key` at its top level (column 0). */
const hasKey = (yaml: string, key: string) => new RegExp(`^${key}[ \\t]*:`, 'm').test(yaml)

/** Marp's own directives, written in an HTML comment (`<!-- _class: lead -->`). */
const MARP_DIRECTIVE =
  /<!--\s*_?(?:class|paginate|headingDivider|backgroundColor|backgroundImage|header|footer|color)\s*:/

/** Slidev's slot marks (`::right::`) and a page's own settings between `---` lines. */
const SLIDEV_SLOT = /^::[a-z][\w-]*::[ \t]*$/m
const SLIDEV_PAGE_SETTINGS =
  /\n---[ \t]*\r?\n(?:[a-zA-Z][\w-]*[ \t]*:[^\n]*\r?\n)+---[ \t]*(?:\r?\n|$)/

/** Quarto's Reveal.js output, named directly or as a nested format. */
const QUARTO_FORMAT = /^format[ \t]*:[ \t]*(?:revealjs\b|\r?\n[ \t]+revealjs[ \t]*:)/m
const QUARTO_DIV = /^:{3,}[ \t]*\{[^}\n]*\.(?:columns|notes)\b[^}\n]*\}[ \t]*$/m

/**
 * The slide tool a file is written for, by its extension and text; undefined for plain
 * Markdown. The order settles a file that shows several: Marp's own switch, then Quarto's
 * format or extension, Marp's directives, Slidev's settings and slots, Quarto's divs.
 */
export function detectSlideFormat(text: string, extension: string): SlideFormat | undefined {
  const { yaml = '', body } = splitFrontmatter(text)
  if (/^marp[ \t]*:[ \t]*true[ \t]*$/m.test(yaml)) return 'marp'
  if (extension === '.qmd' || QUARTO_FORMAT.test(yaml)) return 'quarto'
  if (MARP_DIRECTIVE.test(body)) return 'marp'
  if (hasKey(yaml, 'theme') || hasKey(yaml, 'layout')) return 'slidev'
  if (SLIDEV_SLOT.test(body) || SLIDEV_PAGE_SETTINGS.test(`\n${body}`)) return 'slidev'
  if (QUARTO_DIV.test(body)) return 'quarto'
  return undefined
}
