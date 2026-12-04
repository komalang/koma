import { expect, it } from 'vitest'
import {
  komaSelectorToCss,
  readKomaStyleSelector,
  readKomaStyleSelectorList,
} from './style-selector'

it('reads only a simple Koma tag, id, classes or universal selector', () => {
  expect(readKomaStyleSelector('theorem#result.important')).toEqual({
    tag: 'theorem',
    id: 'result',
    classes: ['important'],
  })
  expect(readKomaStyleSelector('.important')).toEqual({ classes: ['important'] })
  expect(readKomaStyleSelector('#1')).toEqual({ id: '1', classes: [] })
  expect(readKomaStyleSelector('*')).toEqual({ classes: [] })
  for (const unsupported of ['', 'body p', 'title:hover', '[foo]', 'a > b', 'a,b', 'a::before'])
    expect(readKomaStyleSelector(unsupported), unsupported).toBeUndefined()
})

it('requires every member of a selector list to be supported', () => {
  expect(readKomaStyleSelectorList('title, .important, #result')).toEqual([
    { tag: 'title', classes: [] },
    { classes: ['important'] },
    { id: 'result', classes: [] },
  ])
  for (const invalid of ['title,', 'title, body > p', ',title'])
    expect(readKomaStyleSelectorList(invalid)).toBeUndefined()
})

it('uses authored identities only and preserves selector specificity', () => {
  expect(komaSelectorToCss({ tag: 'theorem', id: 'r', classes: ['x'] })).toBe(
    ':where(.koma[data-tag][data-tag="theorem"][data-koma-id="r"][data-koma-classes~="x"])' +
      ':is(koma-specificity,*):is(#koma-specificity,*):is(.koma-specificity,*)',
  )
})

it('TBL-007: the bare table tag also reaches a Markdown table, but not the one inside a [table]', () => {
  expect(komaSelectorToCss({ tag: 'table', classes: [] })).toBe(
    ':where(.koma[data-tag][data-tag="table"], table:not(.koma[data-tag="table"] table))' +
      ':is(koma-specificity,*)',
  )
  // With a class or an id it names a written [table] only, as any other tag does.
  expect(komaSelectorToCss({ tag: 'table', classes: ['wide'] })).toBe(
    ':where(.koma[data-tag][data-tag="table"][data-koma-classes~="wide"])' +
      ':is(koma-specificity,*):is(.koma-specificity,*)',
  )
})

it('accepts escaped CSS identifiers without turning them into CSS syntax', () => {
  for (const [source, tag] of [
    ['emotion-😍', 'emotion-😍'],
    ['a-\\:x', 'a-:x'],
    ['a-\\]x', 'a-]x'],
    ['a-\\#x', 'a-#x'],
    ['a-\\.x', 'a-.x'],
    ['a-\\,x', 'a-,x'],
    ['a-\\"x', 'a-"x'],
    ['a-\\\\x', 'a-\\x'],
  ]) {
    const selector = readKomaStyleSelector(source as string)
    expect(selector?.tag, source).toBe(tag)
    expect(readKomaStyleSelectorList(`${source}, title`)?.[0]).toEqual(selector)
    const css = komaSelectorToCss(selector as { tag: string; classes: string[] })
    expect(css).toContain('[data-tag=')
  }
  expect(readKomaStyleSelector('a|b')).toBeUndefined()
  expect(readKomaStyleSelector('a:hover')).toBeUndefined()
})

it('THM-001: the bare caption and figcaption tags reach the captions as drawn', () => {
  expect(komaSelectorToCss({ tag: 'caption', classes: [] })).toBe(
    ':where(.koma[data-tag][data-tag="caption"], table > caption):is(koma-specificity,*)',
  )
  expect(komaSelectorToCss({ tag: 'figcaption', classes: [] })).toBe(
    ':where(.koma[data-tag][data-tag="figcaption"], figcaption):is(koma-specificity,*)',
  )
  // A class names a written element only; a name that is not a caption reaches no caption.
  expect(komaSelectorToCss({ tag: 'caption', classes: ['x'] })).not.toContain('table >')
  expect(komaSelectorToCss({ tag: 'constructor', classes: [] })).toBe(
    ':where(.koma[data-tag][data-tag="constructor"]):is(koma-specificity,*)',
  )
})

it('LANG-038: reads a Markdown part inside an element, alone, and after another part', () => {
  expect(
    readKomaStyleSelectorList('box.soft p, li, p + p, :is(p, ul, ol, dl) + :is(p, ul)'),
  ).toEqual([
    { tag: 'box', classes: ['soft'], part: ['p'] },
    { classes: [], part: ['li'] },
    { classes: [], part: ['p'], previous: ['p'] },
    { classes: [], part: ['p', 'ul'], previous: ['p', 'ul', 'ol', 'dl'] },
  ])
  expect(readKomaStyleSelectorList('callout h3, #r td, * img, .x th')).toEqual([
    { tag: 'callout', classes: [], part: ['h3'] },
    { id: 'r', classes: [], part: ['td'] },
    { classes: [], part: ['img'] },
    { classes: ['x'], part: ['th'] },
  ])
  // Lists only beside `+`, in `:is()` there too.
  expect(readKomaStyleSelectorList('p + ul, ul + p, p + :is(ul)')).toEqual([
    { classes: [], part: ['ul'], previous: ['p'] },
    { classes: [], part: ['p'], previous: ['ul'] },
    { classes: [], part: ['ul'], previous: ['p'] },
  ])
  for (const unsupported of [
    'ul',
    ':is(ul)',
    'box :is(ul, li)',
    'box ul',
    'box > p',
    'p ~ p',
    'box p li',
    'p box',
    'p p',
    'p.x',
    'p#y',
    'p:first-child',
    'box p:hover',
    'box p[data-x]',
    'box strong',
    'box a',
    'p + box',
    'box + p',
    'p + p + p',
    ':is(p, strong) + p',
    ':is(p.x) + p',
  ])
    expect(readKomaStyleSelectorList(unsupported), unsupported).toBeUndefined()
})

it("LANG-038: a part weighs one tag and never selects frames' text or footnotes", () => {
  const css = komaSelectorToCss({ classes: [], part: ['p'] })
  expect(css).toMatch(/^:where\(p:not\(.*\)\):is\(koma-specificity,\*\)$/)
  expect(css).toContain('[data-slot="title"]')
  expect(css).toContain('.footnote')
  // An element and a part weigh the element's tag and class, then one tag.
  const inside = komaSelectorToCss({ tag: 'box', classes: ['soft'], part: ['p'] })
  expect(inside.split(':is(koma-specificity,*)')).toHaveLength(3)
  expect(inside.split(':is(.koma-specificity,*)')).toHaveLength(2)
  // `p + p` weighs two tags; an `:is()` list weighs one.
  expect(
    komaSelectorToCss({ classes: [], part: ['p'], previous: ['p'] }).split(
      ':is(koma-specificity,*)',
    ),
  ).toHaveLength(3)
  // A heading is every local heading, however deep its marks.
  expect(komaSelectorToCss({ classes: [], part: ['h3'] })).toContain(':is(h3,h4,h5,h6).heading')
})
