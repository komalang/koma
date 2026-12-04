import { describe, expect, it } from 'vitest'
import { applyChanges, formatKoma } from '../../format'
import { findingFixIsSafe } from '../../format/fix-safety'
import { readText } from '../../text'
import { isElement, type Node, walk } from '../../tree'
import { findingAdvice } from '../finding-advice'
import { shapeRadiusOf, shapeTypeOf, withoutDeclaration } from './shape'

const page = (body: string) => `+++\n\n${body}\n`
const codes = (text: string) => readText(text).findings.map((f) => f.code)
const found = (text: string, code: string) =>
  readText(text).findings.filter((finding) => finding.code === code)
const elements = (text: string): Node[] => {
  const out: Node[] = []
  walk(readText(text).tree, (n) => {
    if (isElement(n)) out.push(n)
  })
  return out
}
const first = (text: string) => elements(text)[0] as Node
const fixed = (text: string, code: string) => {
  const fix = found(text, code)[0]?.fix
  if (!fix) throw new Error(`no fix for ${code}`)
  return text.slice(0, fix.from) + fix.insert + text.slice(fix.to)
}
const formatted = (text: string) => applyChanges(text, formatKoma(text).changes)

describe('LANG-041: a shape is a rectangle or an ellipse, its corners written radius', () => {
  it('reads type and radius, a rectangle when type is left out', () => {
    const rect = page('[shape type=rect x=10% y=30% w=320px h=180px radius=16px: Measure]')
    expect(codes(rect)).toEqual([])
    expect(shapeTypeOf(first(rect))).toBe('rect')
    expect(shapeRadiusOf(first(rect))).toEqual({ n: 16, unit: 'px' })
    const share = page('[shape x=0 y=0 w=320px h=180px radius=10%: A]')
    expect(codes(share)).toEqual([])
    expect(shapeTypeOf(first(share))).toBe('rect')
    expect(shapeRadiusOf(first(share))).toEqual({ n: 10, unit: '%' })
    const zero = page('[shape type=rect x=0 y=0 w=320px h=180px radius=0: A]')
    expect(codes(zero)).toEqual([])
    expect(shapeRadiusOf(first(zero))?.n).toBe(0)
    const ellipse = page('[shape type=ellipse .tint x=55% y=30% w=240px h=240px: Compare]')
    expect(codes(ellipse)).toEqual([])
    expect(shapeTypeOf(first(ellipse))).toBe('ellipse')
  })

  it('says a type it does not have and draws a rectangle', () => {
    const text = page('[shape type=triangle x=0 y=0 w=100px h=60px: A]')
    expect(found(text, 'bad-value').map((f) => f.detail)).toEqual(['type'])
    expect(shapeTypeOf(first(text))).toBe('rect')
  })

  it('takes radius as a length in px or %, and says a number or a unit it does not take', () => {
    expect(found(page('[shape x=0 y=0 w=100px h=60px radius=8: A]'), 'missing-unit')).toHaveLength(
      1,
    )
    expect(found(page('[shape x=0 y=0 w=100px h=60px radius=1em: A]'), 'bad-unit')).toHaveLength(1)
    expect(found(page('[shape x=0 y=0 w=100px h=60px radius=-4px: A]'), 'bad-value')).toHaveLength(
      1,
    )
    // On a box, radius is still a look written as an attribute (LANG-004).
    expect(codes(page('[box x=0 y=0 w=100px h=60px radius=8px: A]'))).toEqual([
      'presentation-attribute',
    ])
  })

  it('says radius on an ellipse, keeps it, and its one safe fix removes it', () => {
    const text = page('[shape type=ellipse radius=8px x=0 y=0 w=100px h=100px: A]')
    const [finding] = found(text, 'radius-on-ellipse')
    expect(finding).toMatchObject({ level: 'warning', detail: 'radius' })
    expect(fixed(text, 'radius-on-ellipse')).toBe(
      page('[shape type=ellipse x=0 y=0 w=100px h=100px: A]'),
    )
    // The formatter does not remove it: turned back into a rectangle it would count.
    expect(formatted(text)).toContain('radius=8px')
  })

  it('says border-radius in a shape’s style: a rectangle moves it to radius, an ellipse drops it', () => {
    const rect = page(
      '[shape type=rect x=0 y=0 w=100px h=60px style="color: red; border-radius: 8px": A]',
    )
    expect(found(rect, 'shape-border-radius')[0]).toMatchObject({ level: 'warning' })
    expect(fixed(rect, 'shape-border-radius')).toBe(
      page('[shape type=rect x=0 y=0 w=100px h=60px radius=8px style="color: red": A]'),
    )
    const alone = page('[shape type=rect x=0 y=0 w=100px h=60px style="border-radius: 8px": A]')
    expect(fixed(alone, 'shape-border-radius')).toBe(
      page('[shape type=rect x=0 y=0 w=100px h=60px radius=8px: A]'),
    )
    const ellipse = page(
      '[shape type=ellipse x=0 y=0 w=100px h=100px style="border-radius: 8px": A]',
    )
    expect(fixed(ellipse, 'shape-border-radius')).toBe(
      page('[shape type=ellipse x=0 y=0 w=100px h=100px: A]'),
    )
  })

  it('marks a fix that only takes border-radius out safe, and one that moves it to radius not', () => {
    const safe = (text: string) =>
      findingFixIsSafe(found(page(text), 'shape-border-radius')[0] ?? { code: '' })
    expect(safe('[shape type=ellipse x=0 y=0 w=60px h=60px style="border-radius: 8px": A]')).toBe(
      true,
    )
    expect(
      safe('[shape type=rect radius=4px x=0 y=0 w=90px h=60px style="border-radius: 8px": A]'),
    ).toBe(true)
    expect(safe('[shape type=rect x=0 y=0 w=90px h=60px style="border-radius: 8px": A]')).toBe(
      false,
    )
    // Its advice says to take it out first, and writes radius only for a rectangle.
    expect(
      findingAdvice(
        found(
          page('[shape type=ellipse x=0 y=0 w=60px h=60px style="border-radius: 8px": A]'),
          'shape-border-radius',
        )[0] ?? { code: '' },
      ),
    ).toMatch(/^remove border-radius/)
  })

  it('writes a style without one declaration, the rest as written', () => {
    expect(withoutDeclaration('stroke-width: 3px; border-radius: 4px', 'border-radius')).toBe(
      'stroke-width: 3px',
    )
    expect(withoutDeclaration('border-radius: 4px', 'border-radius')).toBe('')
    expect(withoutDeclaration('font-family: "a;b"; color: red', 'color')).toBe('font-family: "a;b"')
  })

  it('leaves an inserted outline box a box, unsaid', () => {
    const text = page('[box .outline x=0 y=0 w=400px h=240px style="border-radius: 24px":]')
    expect(codes(text)).toEqual([])
    expect(formatted(text)).toBe(text)
    expect(shapeTypeOf(first(text))).toBeUndefined()
  })
})
