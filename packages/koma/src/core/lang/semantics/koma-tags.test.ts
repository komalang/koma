import { expect, it } from 'vitest'
import { BUILTIN_KOMA_TAGS, resolveKomaTags } from './koma-tags'

it('resolves custom and built-in tags through the same semantic model without assigning a slot', () => {
  const { tags, problems } = resolveKomaTags({
    'lab-theorem': { extends: 'box' },
    'lab-headline': { extends: 'title' },
  })
  expect(problems).toEqual([])
  expect(tags['lab-theorem']).toEqual({ content: 'flow', defaultSlot: 'lab-theorem' })
  expect(tags['lab-headline']).toEqual({
    content: 'flow',
    semantic: 'title',
    defaultSlot: 'lab-headline',
  })
  expect(tags.title?.semantic).toBe('title')
  expect(tags.koma).toBeUndefined()
})

it('diagnoses unknown bases, built-in collisions and unsupported structural extensions', () => {
  const result = resolveKomaTags({
    'lab-missing': { extends: 'absent' },
    'lab-branch': { extends: 'col' },
    title: { extends: 'box' },
    'bad name': { extends: 'box' },
  })
  expect(result.problems.filter((problem) => problem.includes('unsupported base'))).toHaveLength(2)
  expect(result.problems.some((problem) => problem.includes('built-in'))).toBe(true)
  expect(result.problems.some((problem) => problem.includes('invalid tag name'))).toBe(true)
  expect(result.tags['lab-branch']).toBeUndefined()
  expect(result.tags.title?.semantic).toBe('title')
})

it('diagnoses raw-language bases until theme declarations can participate in scanning', () => {
  const result = resolveKomaTags({ 'lab-equation': { extends: 'math' } })
  expect(result.tags['lab-equation']).toBeUndefined()
  expect(result.problems).toContain('tag "lab-equation": unsupported base "math"')
})

it('reserves all hyphenated names for custom tags', () => {
  expect(Object.keys(BUILTIN_KOMA_TAGS).every((name) => !name.includes('-'))).toBe(true)
})

it('LANG-038: the Markdown part names are reserved and never name a tag', () => {
  const { tags, problems } = resolveKomaTags(
    Object.fromEntries(
      ['p', 'li', 'h3', 'img', 'th', 'td'].map((name) => [name, { extends: 'box' }]),
    ),
  )
  expect(problems).toHaveLength(6)
  for (const name of ['p', 'li', 'h3', 'img', 'th', 'td']) {
    expect(tags[name]).toBeUndefined()
    expect(BUILTIN_KOMA_TAGS[name]).toBeUndefined()
  }
})
