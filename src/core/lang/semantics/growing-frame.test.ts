import { describe, expect, it } from 'vitest'
import { readText } from '../text'
import { type Node, nodes, pages, text } from '../tree'
import { resolvedGrowingFrame } from './slot-placement'

/** A theme layout that declares its own footer, of one line, and a body above it. */
const FOOTED = {
  footed: { title: [5, 10, 90, 9], body: [5, 30, 90, 50], footer: [10, 85, 60, 5] },
} as const

const footerOf = (source: string, layouts?: typeof FOOTED) => {
  const { tree } = readText(`${source}\n`, layouts)
  const page = pages(tree)[0] as Node
  return nodes(page).find((k) => text(k, 'name') === 'footer') as Node
}

describe('a footer in the footer band', () => {
  it('THM-011, THM-024: a footer with no place or height stands in the footer band', () => {
    // The default footer's frame ends 3% above the page's edge, on the page number's line. How far
    // it grows is the band's max-height, no longer the frame above it (THM-024).
    expect(resolvedGrowingFrame(footerOf('[title: T]\n[main: B]\n[footer: Source]'))).toEqual({
      bottom: 97,
    })
  })

  it('THM-011, THM-024: a theme footer frame is the frame of one line, in the footer band', () => {
    const footer = footerOf('===\nlayout: footed\n===\n[title: T]\n[main: B]\n[footer: S]', FOOTED)
    expect(resolvedGrowingFrame(footer)).toEqual({ bottom: 90 })
    // Its height follows its text: the frame's height is not written onto it.
    expect(footer.attrs.some(([key]) => key === 'h')).toBe(false)
  })

  it('THM-011, THM-024: a footer whose source sets its place or its height stays where the source puts it', () => {
    expect(resolvedGrowingFrame(footerOf('[title: T]\n[footer h=6%: Source]'))).toBeUndefined()
    expect(resolvedGrowingFrame(footerOf('[title: T]\n[footer y=80%: Source]'))).toBeUndefined()
  })
})
