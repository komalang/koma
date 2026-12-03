import { describe, expect, it } from 'vitest'
import { showsSurface } from './style-colours'

describe('THM-008: the room inside goes with a surface the element’s own style shows', () => {
  it('sees a fill, a line and a shadow', () => {
    expect(showsSurface('background-color: #eef3fd')).toBe(true)
    expect(showsSurface('border-style: solid')).toBe(true)
    expect(showsSurface('border-width: 1px; border-style: solid; border-color: #333')).toBe(true)
    expect(showsSurface('border-style: none solid none none')).toBe(true)
    expect(showsSurface('box-shadow: 0 4px 16px rgb(0 0 0 / 0.1)')).toBe(true)
  })

  it('sees nothing in a style that draws nothing', () => {
    expect(showsSurface('')).toBe(false)
    expect(showsSurface('color: red; padding: 8px')).toBe(false)
    expect(showsSurface('background-color: transparent')).toBe(false)
    expect(showsSurface('background-color: rgba(0, 0, 0, 0)')).toBe(false)
    expect(showsSurface('background-color: rgb(0 0 0 / 0)')).toBe(false)
    expect(showsSurface('box-shadow: none')).toBe(false)
    // A line colour or width with no line style draws no line.
    expect(showsSurface('border-color: #333; border-width: 2px')).toBe(false)
    expect(showsSurface('border-style: none')).toBe(false)
    expect(showsSurface('border-style: solid; border-width: 0')).toBe(false)
  })
})

describe('LANG-004, THM-008: a line on one side of the frame is a surface too', () => {
  it('sees a side written as its shorthand or its longhands', () => {
    expect(showsSurface('border-bottom: 2px solid #2d287f')).toBe(true)
    expect(showsSurface('border-left-style: solid; border-left-width: 4px')).toBe(true)
    expect(showsSurface('border-top-style: dashed')).toBe(true)
    // The side's own style draws, where the shared one says none.
    expect(showsSurface('border-style: none; border-right: 1px solid red')).toBe(true)
  })

  it('sees nothing in a side that draws nothing', () => {
    expect(showsSurface('border-bottom: none')).toBe(false)
    expect(showsSurface('border-bottom: 0 solid red')).toBe(false)
    expect(showsSurface('border-top-color: red; border-top-width: 2px')).toBe(false)
    expect(showsSurface('border-bottom: 2px solid red; border-bottom-style: none')).toBe(false)
    expect(showsSurface('border-style: none solid none none; border-width: 2px 0')).toBe(false)
  })
})
