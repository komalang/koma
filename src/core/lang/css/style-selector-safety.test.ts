// @vitest-environment jsdom
import { expect, it } from 'vitest'
import {
  komaSelectorToCss,
  readKomaStyleSelector,
  readKomaStyleSelectorList,
} from './style-selector'

it('matches escaped tag values exactly without CSS selector injection', () => {
  for (const [source, name] of [
    ['a-\\:x', 'a-:x'],
    ['a-\\]x', 'a-]x'],
    ['a-\\#x', 'a-#x'],
    ['a-\\.x', 'a-.x'],
    ['a-\\,x', 'a-,x'],
    ['a-\\"x', 'a-"x'],
    ['a-\\\\x', 'a-\\x'],
    ['a-\\<x', 'a-<x'],
    ['a-\\{x', 'a-{x'],
    ['a-\\}x', 'a-}x'],
    ['a-\\;x', 'a-;x'],
  ] as const) {
    const target = document.createElement('div')
    target.className = 'koma'
    target.setAttribute('data-tag', name)
    const other = document.createElement('div')
    other.className = 'koma'
    other.setAttribute('data-tag', 'other')
    const host = document.createElement('div')
    host.append(target, other)
    const selector = readKomaStyleSelector(source)
    if (!selector) throw Error(`Could not parse ${source}`)
    expect(host.querySelectorAll(komaSelectorToCss(selector)), source).toHaveLength(1)
    expect(host.querySelector(komaSelectorToCss(selector)), source).toBe(target)
  }
  expect(readKomaStyleSelectorList('title, body > p')).toBeUndefined()
})

it("LANG-038: a part selects what an element holds, not frame text, footnotes or a figure's picture", () => {
  const host = document.createElement('div')
  host.innerHTML = [
    '<div class="koma" data-tag="box" data-koma-classes="soft"><p id="in-box">a</p><p id="next">b</p><img id="md-img"></div>',
    '<div class="koma" data-tag="title" data-slot="title"><h2 data-koma-semantic><span>t</span></h2></div>',
    '<div class="koma" data-tag="label" data-slot="label"><p id="label" data-koma-semantic>l</p></div>',
    '<div class="koma" data-tag="subtitle" data-slot="subtitle"><dl><dt>x</dt></dl><p id="sub">s</p></div>',
    '<div class="koma" data-tag="main" data-slot="main"><p id="in-body">c</p><h4 class="heading" id="deep">h</h4></div>',
    '<div class="flow slot koma" data-slot="references"><p class="footnote" id="note">n</p></div>',
    '<div class="koma" data-tag="figure"><img id="figure-img"></div>',
  ].join('')
  const ids = (source: string) => {
    const selectors = readKomaStyleSelectorList(source)
    if (!selectors) throw Error(`Could not read ${source}`)
    return [...host.querySelectorAll(selectors.map((s) => komaSelectorToCss(s)).join(','))].map(
      (element) => element.id,
    )
  }
  expect(ids('p')).toEqual(['in-box', 'next', 'in-body'])
  expect(ids('box.soft p')).toEqual(['in-box', 'next'])
  expect(ids('p + p')).toEqual(['next'])
  expect(ids('img')).toEqual(['md-img'])
  expect(ids('h3')).toEqual(['deep'])
})
