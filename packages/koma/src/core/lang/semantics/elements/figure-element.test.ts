import { expect, it } from 'vitest'
import { applyChanges, formatKoma } from '../../format'
import { readWritten } from '../../text'
import { text, walk } from '../../tree'

it('recognizes a figure resource without inventing a second authored element', () => {
  const source = '[figure #result src="assets/my plot.svg" alt="A graph": **Result**]\n'
  const read = readWritten(source)
  const images: string[] = []
  walk(read.tree, (node) => {
    if (node.head === 'img')
      images.push(`${text(node, 'src')}|${text(node, 'alt')}|${node.generated}`)
  })
  expect(images).toEqual(['assets/my plot.svg|A graph|figure-image'])
  expect(read.findings.filter((finding) => finding.level === 'error')).toEqual([])
  const formatted = applyChanges(source, formatKoma(source).changes)
  expect(formatted).toContain('src="assets/my plot.svg" alt="A graph"')
  expect(formatted).toContain('**Result**')
  expect(applyChanges(formatted, formatKoma(formatted).changes)).toBe(formatted)
})

it('LANG-004 LANG-034: reports a missing source, and says nothing of a picture with no alt or an empty one', () => {
  expect(readWritten('[image:]\n').findings.map((finding) => finding.code)).toEqual([])
  expect(readWritten('[image src="":]\n').findings.map((finding) => finding.code)).toContain(
    'bad-value',
  )
  expect(readWritten('[figure:\n  [image src="graph.svg":]\n  Caption\n]\n').findings).toEqual([])
  expect(readWritten('[figure:]\n').findings).toEqual([])
  expect(readWritten('[image src="graph.svg" alt="":]\n').findings).toEqual([])
})
