import { expect, expectTypeOf, it } from 'vitest'
import { readText } from './text'
import {
  type Child,
  type ContainerNode,
  isContainer,
  isElement,
  isNode,
  isSourceNotes,
  isSourcePage,
  type Node,
  node,
  text,
  walk,
} from './tree'

it('LANG-013: containers and other nodes narrow separately from text', () => {
  const inspect = (child: Child): string => {
    if (isContainer(child)) {
      expectTypeOf(child.head).toEqualTypeOf<'container'>()
      return child.head
    }
    expectTypeOf(child).toEqualTypeOf<Node | string>()
    return isNode(child) ? child.head : child.toUpperCase()
  }
  expect([node('container'), node('p'), 'text'].map(inspect)).toEqual(['container', 'p', 'TEXT'])
})

it('LANG-013: source provenance separates elements, pages and notes from generated containers', () => {
  const source = [
    '===',
    'logo: mark.svg',
    'logo-alt: Mark',
    '===',
    '+++',
    '',
    '[title: Heading]',
    '[col: Left]',
    '[col: Right]',
    '[box x=1%: Text[^a]]',
    '[^a]: Footnote',
    'Unplaced text',
    '"""',
    'Speaker notes',
    '"""',
  ].join('\n')
  const read = readText(source)
  const containers: ContainerNode[] = []
  walk(read.tree, (node) => {
    if (isContainer(node)) containers.push(node)
    return undefined
  })
  expect(containers.filter(isSourcePage)).toHaveLength(1)
  expect(containers.filter(isSourceNotes)).toHaveLength(1)
  const elements = containers.filter(isElement)
  expect(elements.map((node) => source.slice(node.src.from, node.src.from + 1))).toEqual([
    '[',
    '[',
    '[',
    '[',
  ])
  expect(elements.map((node) => text(node, 'name') ?? 'box')).toEqual([
    'title',
    'col',
    'col',
    'box',
  ])
  const generated = containers.filter((node) => !node.src)
  expect(generated).toContain(read.tree)
  expect(generated.map((node) => text(node, 'role'))).toEqual(
    expect.arrayContaining(['flow', 'split', 'references', 'logo']),
  )
  // A run of bare text is a box the reader made, not an element (LANG-008).
  expect(generated.some((node) => node.generated === 'unplaced-text')).toBe(true)
  expect(generated.some(isElement)).toBe(false)
  expect(containers.filter(isSourcePage).some(isElement)).toBe(false)
  expect(containers.filter(isSourceNotes).some(isElement)).toBe(false)
  const first = elements[0]
  if (!first) throw Error('Missing authored element')
  const { kind: _kind, ...range } = first.src
  const copied: Node = { ...node('container'), src: range }
  expect(isElement(copied)).toBe(false)
})

it('LANG-013: Markdown emphasis and text are not Koma elements', () => {
  const read = readText('[main: Before *emphasis* after]\n')
  const all: Node[] = []
  walk(read.tree, (entry) => {
    all.push(entry)
    return undefined
  })
  const emphasis = all.find((entry) => entry.head === 'em')
  expect(emphasis).toBeDefined()
  expect(emphasis && isElement(emphasis)).toBe(false)
  expect(isElement('plain text')).toBe(false)
  expect(all.filter(isElement)).toHaveLength(1)
})
