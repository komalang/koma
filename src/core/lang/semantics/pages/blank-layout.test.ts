import { describe, expect, it } from 'vitest'
import { readText } from '../../text'
import { attr, nodes, pages, text } from '../../tree'
import { astrayKomaElement } from '../slot-placement'
import { pageSource } from './new-page'

const first = (source: string) => {
  const read = readText(source)
  const page = pages(read.tree)[0]
  if (!page) throw new Error('Missing page')
  return { read, page }
}

describe('the blank layout (LANG-010)', () => {
  it('LANG-010: a frame tag on a blank page is said as on any layout that lacks it', () => {
    const blank = first('---\nlayout: blank\n---\n\n[title: Heading]\n[main:\n  Words.\n]\n')
    const section = first('---\nlayout: section\n---\n\n[title: Heading]\n[main:\n  Words.\n]\n')
    const said = (read: ReturnType<typeof readText>) =>
      read.findings.filter((f) => f.code === 'slot-not-in-layout').map((f) => f.detail)
    // The section layout lacks a body; blank lacks the title too. Each lacking tag is said alike.
    expect(said(section.read)).toHaveLength(1)
    expect(said(blank.read)).toHaveLength(2)
    expect(blank.read.findings.map((f) => f.code)).not.toContain('unknown-layout')
    expect(text(blank.page, 'layout')).toBe('blank')
    expect(nodes(blank.page).filter((k) => astrayKomaElement(k))).toHaveLength(2)
  })

  it('LANG-010: elements placed with x and y stand where written, with nothing said', () => {
    const blank = first(
      '---\nlayout: blank\n---\n\n[box x=10% y=20% w=30% h=15%: Free]\n[box x=50% y=40% w=40% h=20%: Also free]\n',
    )
    expect(blank.read.findings).toEqual([])
    const [box] = nodes(blank.page)
    if (!box) throw new Error('Missing box')
    expect(attr(box, 'x')).toEqual({ type: 'length', unit: '%', n: 10 })
    expect(nodes(blank.page).some((k) => astrayKomaElement(k))).toBe(false)
  })

  it('LANG-010, SLD-001: a new blank page starts with no frame tags', () => {
    expect(pageSource('blank')).toBe('+++\n\n---\nlayout: blank\n---\n')
  })

  it('LANG-002, LANG-010: paginate is read on a blank page as on any other', () => {
    const blank = first('===\npaginate: true\n===\n\n---\nlayout: blank\npaginate: false\n---\n')
    expect(blank.read.findings).toEqual([])
    expect(text(blank.page, 'paginate')).toBe('false')
  })
})
