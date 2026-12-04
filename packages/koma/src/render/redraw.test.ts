// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import { dockSlotEditor, IN_SLOT_EDITOR, redraw } from './redraw'

describe('slot editing context', () => {
  it('LYT-005: redraw keeps preceding and following blocks and nested boxes visible', () => {
    const section = document.createElement('section')
    const drawing = (offset = 0) =>
      `<section class="slide" data-slide-from="100"><div class="slot" data-slot="main"><p data-from="0" data-to="6">Before</p><ul data-from="${8 + offset}" data-to="${20 + offset}"><li>Item</li></ul><div class="box" data-from="22" data-to="30">Child</div><p data-from="32" data-to="37">After</p></div></section>`
    section.innerHTML = drawing()
    const slot = section.querySelector('.slot') as HTMLElement
    const editor = document.createElement('div')
    editor.setAttribute(IN_SLOT_EDITOR, '')
    slot.prepend(editor)
    dockSlotEditor(editor, { from: 108, to: 120 })
    expect([...slot.children].map((child) => child.textContent)).toEqual([
      'Before',
      '',
      'Item',
      'Child',
      'After',
    ])
    expect([...slot.querySelectorAll('.written-over')].map((block) => block.tagName)).toEqual([
      'UL',
    ])
    redraw(section, drawing(1))
    expect(section.querySelector(`[${IN_SLOT_EDITOR}]`)).toBe(editor)
    expect(editor.previousElementSibling?.textContent).toBe('Before')
    expect(slot.querySelectorAll('.written-over')).toHaveLength(1)
    expect(slot.querySelector('.box')?.classList.contains('written-over')).toBe(false)
    dockSlotEditor(editor, { from: 109, to: 121 })
    expect(editor.nextElementSibling?.tagName).toBe('UL')
  })
  it('BOX-001: an editor among the komas a column holds stays in that column, not its sibling', () => {
    const section = document.createElement('section')
    const column = (from: number, words: string) =>
      `<div class="koma" data-tag="col" data-from="${from}" data-to="${from + 40}"><div class="koma" data-tag="box" data-from="${from + 6}" data-to="${from + 16}"><p>Pic</p></div><p data-from="${from + 20}" data-to="${from + 20 + words.length}">${words}</p></div>`
    const drawing = (words: string) =>
      `<div class="box koma" data-slot="main" data-from="0" data-to="200"><div class="koma-split">${column(10, 'One')}${column(60, words)}</div></div>`
    section.innerHTML = drawing('Two')
    const second = section.querySelector<HTMLElement>('[data-from="60"]') as HTMLElement
    const editor = document.createElement('div')
    editor.setAttribute(IN_SLOT_EDITOR, '')
    second.prepend(editor)
    dockSlotEditor(editor, { from: 80, to: 83 })
    // The editor is never taken out of the page, which would take its focus and composition.
    const moves = new MutationObserver(() => {})
    moves.observe(section, { childList: true, subtree: true })
    redraw(section, drawing('Two more'))
    const taken = moves.takeRecords().flatMap((record) => [...record.removedNodes])
    expect(taken).not.toContain(editor)
    expect(editor.parentElement?.dataset.from).toBe('60')
    expect(section.contains(editor)).toBe(true)
    expect(editor.previousElementSibling?.textContent).toBe('Pic')
    expect(editor.nextElementSibling?.classList.contains('written-over')).toBe(true)
    expect(section.querySelector('[data-from="10"] [data-in-slot-editor]')).toBeNull()
  })
  it('BOX-001: an edit before the slot that moves its start keeps the editor open', () => {
    const section = document.createElement('section')
    const drawing = (shift: number) =>
      `<p data-from="0" data-to="${8 + shift}">Title</p><div class="box koma" data-slot="main" data-from="${11 + shift}" data-to="${40 + shift}"><ul data-from="${18 + shift}" data-to="${22 + shift}"><li>a</li></ul></div>`
    section.innerHTML = drawing(0)
    const slot = section.querySelector<HTMLElement>('[data-slot="main"]') as HTMLElement
    const editor = document.createElement('div')
    editor.setAttribute(IN_SLOT_EDITOR, '')
    slot.prepend(editor)
    dockSlotEditor(editor, { from: 18, to: 22 })
    let gone = false
    editor.addEventListener('slot-gone', () => {
      gone = true
    })
    redraw(section, drawing(1))
    expect(gone).toBe(false)
    expect(section.querySelector(`[${IN_SLOT_EDITOR}]`)).toBe(editor)
  })

  it('BOX-001: an emptied run after a koma keeps the editor after that koma', () => {
    const section = document.createElement('section')
    section.innerHTML =
      '<div class="box koma" data-slot="main" data-from="0" data-to="40"><div class="box koma" data-from="7" data-to="15">x</div></div>'
    const slot = section.querySelector<HTMLElement>('[data-slot="main"]') as HTMLElement
    const editor = document.createElement('div')
    editor.setAttribute(IN_SLOT_EDITOR, '')
    slot.prepend(editor)
    dockSlotEditor(editor, { from: 16, to: 16 })
    expect(editor.previousElementSibling?.textContent).toBe('x')
  })
})
