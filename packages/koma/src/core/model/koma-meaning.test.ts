import { describe, expect, it } from 'vitest'
import { readText } from '../lang/text'
import { type Node, pages, text } from '../lang/tree'
import { resolvePage } from './koma-meaning'

const page = (source: string): Node => {
  const first = pages(readText(source).tree)[0]
  if (!first) throw new Error('no page')
  return first
}
/** A koma as the reader sees it: its slot name, else its id, else its first words. */
const label = (k: Node) => text(k, 'name') ?? text(k, 'id') ?? '?'
const named = (meaning: ReturnType<typeof resolvePage>) => ({
  order: meaning.order.map(label),
  title: meaning.title && label(meaning.title),
  heading: meaning.heading.map(label),
  parts: [...meaning.parts].map(([k, part]) => `${label(k)}=${part}`),
})

describe('the meaning of a page of Koma text (LANG-017)', () => {
  it('LANG-017: roles come from slots; the label, title and subtitle written together are one heading on any page', () => {
    const meaning = resolvePage(
      page(
        '+++\n\n[label: Background]\n[title: Why echoes]\n[subtitle: A short answer]\n[main: Explicit text.]\n[box #memo x=60% y=70%: A note]\n"""\nNot read.\n"""\n',
      ),
    )
    expect(named(meaning)).toEqual({
      order: ['label', 'title', 'subtitle', 'main', 'memo'],
      title: 'title',
      heading: ['label', 'title', 'subtitle'],
      parts: ['label=label', 'title=title', 'subtitle=subtitle'],
    })
  })

  it('LANG-017: coordinates never change roles, the heading or the reading order', () => {
    const top = '+++\n\n[label: Results]\n[title: Fewer moths]\n[main: Warm lamps drew fewer.]\n'
    const moved = top
      .replace('[label:', '[label x=10% y=90%:')
      .replace('[title:', '[title x=0 y=80% w=50% h=10%:')
    expect(named(resolvePage(page(moved)))).toEqual(named(resolvePage(page(top))))
  })

  it('LANG-017: an id or a free place makes no title; a title alone is the whole heading', () => {
    const meaning = resolvePage(
      page(
        '+++\n\n[box #title x=10% y=5%: Looks like a title]\n[title: The title]\n[main: Text between.]\n[subtitle: Apart from it]\n',
      ),
    )
    expect(named(meaning)).toEqual({
      order: ['title', 'title', 'main', 'subtitle'],
      title: 'title',
      heading: ['title'],
      parts: ['title=title', 'subtitle=subtitle'],
    })
    expect(meaning.title && text(meaning.title, 'role')).toBe('title')
  })

  it('LANG-017: only the first title is the page’s; a page without one has no heading', () => {
    const two = resolvePage(page('+++\n\n[title: One]\n[title: Two]\n'))
    expect(two.heading).toHaveLength(1)
    expect([...two.parts.values()]).toEqual(['title'])
    const none = resolvePage(page('+++\n\n[label: Alone]\nText.\n'))
    expect(none.title).toBeUndefined()
    expect(none.heading).toEqual([])
    expect([...none.parts.values()]).toEqual(['label'])
  })

  it('LANG-017: a title inside another koma is not the page’s', () => {
    const meaning = resolvePage(page('+++\n\n[box x=10% y=10%:\n[title: Inner]\n]\n'))
    expect(meaning.title).toBeUndefined()
  })
})
