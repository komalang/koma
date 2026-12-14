import { describe, expect, it } from 'vitest'
import { themeLayoutNames, themePageStyles } from '../../css/theme-settings'
import {
  elementClassChoices,
  layoutDisplayNames,
  pageStyleChoices,
  slideClassesIn,
  tagClassesIn,
  wordsForIdentifier,
} from './page-styles'

const theme = [
  '===',
  'title: Fictional',
  'pageStyles:',
  '  dark: Dark page',
  '  "Bad Name": Ignored',
  'css: |',
  '  page.dark { background: black; }',
  '  page.accent { background: teal; }',
  '  page { color: black; }',
  '===',
  '',
].join('\n')

describe('page styles', () => {
  it('FP-020: lists the classes page.class selects, once each, in written order', () => {
    expect(slideClassesIn(theme)).toEqual(['dark', 'accent'])
    expect(slideClassesIn('[title: No CSS]\n')).toEqual([])
    // Indented `:::` inside an element is Markdown, and a root `:::` block is not applied.
    expect(slideClassesIn('[main:\n  :::\n  page.hidden { color: red; }\n  :::\n]\n')).toEqual([])
    expect(slideClassesIn(':::\npage.hidden { color: red; }\n:::\n')).toEqual([])
  })

  it('FP-020: shows the theme’s declared names, else the class name, theme classes first', () => {
    const deck =
      '===\ncss: |\n  page.quote { color: gray; }\n  page.dark { color: white; }\n===\n[title: A]\n'
    expect(pageStyleChoices(deck, theme)).toEqual([
      { name: 'dark', label: 'Dark page' },
      { name: 'accent', label: 'accent' },
      { name: 'quote', label: 'quote' },
    ])
    expect(pageStyleChoices(deck)).toEqual([
      { name: 'quote', label: 'quote' },
      { name: 'dark', label: 'dark' },
    ])
  })

  it('FP-020: pageStyles keeps valid names and reports the rest', () => {
    const read = themePageStyles(
      new Map<unknown, unknown>([
        ['dark', ' Dark '],
        ['Bad Name', 'x'],
        ['empty', ''],
      ]),
    )
    expect({ ...read.styles }).toEqual({ dark: 'Dark' })
    expect(read.problems).toHaveLength(2)
    expect(themePageStyles('dark').problems).toEqual(['pageStyles must be a mapping'])
  })
})

describe('UI-011: layout names a theme declares', () => {
  const declaring = [
    '===',
    'title: Fictional',
    'layoutNames:',
    '  two-column: Two columns',
    '  "Bad Name": Ignored',
    '===',
    '',
  ].join('\n')

  it('reads `layoutNames` like `pageStyles` and reports what it cannot use', () => {
    expect(layoutDisplayNames(declaring)).toEqual({ 'two-column': 'Two columns' })
    expect(layoutDisplayNames(undefined)).toEqual({})
    const read = themeLayoutNames(
      new Map([
        ['title-left', ''],
        ['x', 'X'],
      ]),
    )
    expect(read.names).toEqual({ x: 'X' })
    expect(read.problems).toEqual(['layoutNames: title-left needs a name to show'])
    expect(themeLayoutNames('no').problems).toEqual(['layoutNames must be a mapping'])
  })

  it('writes an undeclared identifier as words, never raw', () => {
    expect(wordsForIdentifier('two-column')).toBe('Two column')
    expect(wordsForIdentifier('image_right')).toBe('Image right')
    expect(wordsForIdentifier('---')).toBe('---')
  })
})

describe('element classes', () => {
  const themeCss = [
    '===',
    'css: |',
    '  box.citation { font-size: 0.7em; }',
    '  box.tint { background: pink; }',
    '  box.primary { color: red; }',
    '  box.koma-inner { color: red; }',
    '  callout.tip { --koma-marker: "💡"; }',
    '  box.a.b, box#only, box.c p, .loose, page.dark { color: red; }',
    '===',
    '',
  ].join('\n')
  const deck =
    '===\ncss: |\n  box.highlight { background: yellow; }\n  box.citation { color: gray; }\n===\n[box .highlight: A]\n'

  it('FP-034: offers the classes tag.class rules give that name, theme first, once each', () => {
    expect(tagClassesIn(themeCss, 'box')).toEqual(['citation', 'tint', 'primary', 'koma-inner'])
    expect(elementClassChoices(deck, themeCss, 'box')).toEqual(['citation', 'highlight'])
    expect(elementClassChoices(deck, themeCss, 'callout')).toEqual(['tip'])
    // A rule with two classes, an id, a part, no name or another name offers nothing.
    expect(elementClassChoices('[box: A]\n', themeCss, 'shape')).toEqual([])
    expect(tagClassesIn(themeCss, 'page')).toEqual(['dark'])
  })

  it('FP-034: leaves out looks, table styles, colour roles, renderer names and declared styles', () => {
    const sheet =
      '===\ncss: |\n  table.striped { color: red; }\n  table.compact { padding: 0; }\n  box.quote { color: red; }\n===\n'
    expect(elementClassChoices(sheet, undefined, 'table')).toEqual(['compact'])
    expect(elementClassChoices(sheet, undefined, 'box', ['quote'])).toEqual([])
    expect(elementClassChoices('[box: no CSS]\n', undefined, 'box')).toEqual([])
  })
})
