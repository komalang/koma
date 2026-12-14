import { describe, expect, it } from 'vitest'
import { readText } from '../../text'

const read = (body: string) => {
  const source = `+++\n\n${body}\n`
  return { source, findings: readText(source).findings }
}
const fixed = (source: string, fix: { from: number; to: number; insert: string } | undefined) =>
  fix ? source.slice(0, fix.from) + fix.insert + source.slice(fix.to) : source

describe('LANG-004: a look is written in class or style, not as an attribute', () => {
  it('LANG-004: presentation-attribute says each look attribute and moves it into a new style', () => {
    for (const [tag, moved] of [
      ['[box x=10% gap=24px: A]', '[box x=10% style="gap: 24px": A]'],
      ['[box opacity=0.5: ![P](p.png)]', '[box style="opacity: 0.5": ![P](p.png)]'],
      ['[box color=red: A]', '[box style="color: red": A]'],
      ['[box fill="#ffeecc": A]', '[box style="background-color: #ffeecc": A]'],
    ] as const) {
      const { source, findings } = read(tag)
      const said = findings.filter((f) => f.code === 'presentation-attribute')
      expect(said, tag).toHaveLength(1)
      expect(said[0]?.level).toBe('warning')
      expect(fixed(source, said[0]?.fix)).toBe(`+++\n\n${moved}\n`)
      expect(readText(fixed(source, said[0]?.fix)).findings, tag).toEqual([])
    }
  })

  it('LANG-004: presentation-attribute adds to a style already written, wherever it is', () => {
    const before = read('[box style="color: red;" gap=24px: A]')
    const after = fixed(before.source, before.findings[0]?.fix)
    expect(after).toBe('+++\n\n[box style="color: red; gap: 24px": A]\n')
    const later = read('[box gap=2em x=0 style=padding:4px: A]')
    expect(fixed(later.source, later.findings[0]?.fix)).toBe(
      '+++\n\n[box x=0 style="padding:4px; gap: 2em": A]\n',
    )
  })

  it('LANG-004: several looks on one tag move into one style, whichever fix is applied', () => {
    const { source, findings } = read('[box gap=8px x=0 color=red: A]')
    const said = findings.filter((f) => f.code === 'presentation-attribute')
    expect(said.map((f) => f.detail)).toEqual(['gap', 'color'])
    for (const finding of said)
      expect(fixed(source, finding.fix)).toBe('+++\n\n[box style="gap: 8px; color: red" x=0: A]\n')
    const styled = read('[box gap=8px style="padding: 4px" color=red: A]')
    expect(fixed(styled.source, styled.findings[0]?.fix)).toBe(
      '+++\n\n[box style="padding: 4px; gap: 8px; color: red": A]\n',
    )
  })

  it('LANG-004: a look with no one place, or no valid value, is said without a fix', () => {
    for (const tag of ['[box stroke=red: A]', '[box border=1px: A]', '[box color=notacolour: A]']) {
      const said = read(tag).findings.filter((f) => f.code === 'presentation-attribute')
      expect(said, tag).toHaveLength(1)
      expect(said[0]?.fix, tag).toBeUndefined()
    }
  })

  it('LANG-004: what an element is and where it goes stays an attribute', () => {
    const { findings } = read(
      '[callout #a .warn x=10% y=10% w=40% h=20% rotate=5 step=2 marker="⚠" dir=rtl data-custom="keep": A]',
    )
    expect(findings).toEqual([])
    expect(read('[line x1=0 y1=0 x2=100px y2=0 arrow=end:]').findings).toEqual([])
  })

  it('LANG-004, INS-004: a line has no height, so its h is said with a fix that removes it', () => {
    const { source, findings } = read('[line x1=0 y1=0 x2=100px y2=0 h=40px:]')
    expect(findings.map((f) => [f.code, f.level, f.detail])).toEqual([
      ['line-no-height', 'warning', 'h'],
    ])
    expect(fixed(source, findings[0]?.fix)).toBe('+++\n\n[line x1=0 y1=0 x2=100px y2=0:]\n')
    expect(read('[box h=40px: A]').findings).toEqual([])
  })
})

describe('LANG-004: attributes with no prefix are the language’s; an author’s own start with data-', () => {
  it('LANG-004: unknown-attribute says each one the language does not have, where it is written', () => {
    const { source, findings } = read('[box foo=1 x=10% Size=2 data-note="kept" w=30%: A]')
    const said = findings.filter((f) => f.code === 'unknown-attribute')
    expect(
      said.map((f) => [f.level, f.detail, f.range && source.slice(f.range.from, f.range.to)]),
    ).toEqual([
      ['warning', 'foo', 'foo=1'],
      ['warning', 'Size', 'Size=2'],
    ])
    expect(said.every((f) => f.fix === undefined)).toBe(true)
    expect(findings.filter((f) => f.code !== 'unknown-attribute')).toEqual([])
  })

  it('LANG-004: data- attributes, known attributes and looks are not said as unknown', () => {
    for (const tag of [
      '[box data-source=fig3 data-x-y=1: A]',
      '[box #a .card x=10% y=10% w=30% h=20% rotate=15 z=2 step=1 dir=rtl style="color: red": A]',
      '[callout marker=💡: A]',
      '[figure src="a.png" alt="A" crop=(0, 0, 10%, 10%):]',
      '[line x1=0 y1=0 x2=100px y2=100px arrow=end:]',
      '[box slot=left lang=en: A]',
    ]) {
      const codes = read(tag).findings.map((f) => f.code)
      expect(codes, tag).not.toContain('unknown-attribute')
    }
    expect(read('[box gap=24px: A]').findings.map((f) => f.code)).toEqual([
      'presentation-attribute',
    ])
    // `data-` alone names nothing of the author's.
    expect(read('[box data-=1: A]').findings.map((f) => f.code)).toEqual(['unknown-attribute'])
  })

  it('LANG-004: an unknown attribute is kept as written and has no effect', () => {
    const plain = readText('[box x=10%: A]\n')
    const odd = readText('[box x=10% foo=1: A]\n')
    expect(odd.findings.map((f) => f.code)).toEqual(['unknown-attribute'])
    expect(plain.findings).toEqual([])
    const page = (read: typeof plain) =>
      JSON.stringify(read.tree.children[0], (key, value) =>
        key === 'src' || key === 'at' || key === 'line' ? undefined : value,
      ).replace(',["foo",{"type":"number","n":1}]', '')
    expect(page(odd)).toBe(page(plain))
  })
})

it('LANG-004, FMT-009: a box with an unknown attribute is still formatted and reordered', async () => {
  const { applyChanges, formatKoma } = await import('../../format')
  const source = '[box foo=1 x=5%: Text]\n'
  expect(applyChanges(source, formatKoma(source).changes)).toBe('[box x=5% foo=1:\n  Text\n]\n')
})
