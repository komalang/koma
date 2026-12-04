import { describe, expect, it } from 'vitest'
import { applyChanges, formatKoma } from '../format'
import { meaning } from './meaning'

const format = (source: string) => applyChanges(source, formatKoma(source).changes)
describe('page separator formatting', () => {
  it.each([
    ['elements', '[title: A]\n+++\n[title: B]\n', '[title: A]\n\n+++\n\n[title: B]\n'],
    [
      'CSS',
      '[title: A]\n+++\n===\ncss: |\n  page { color: red }\n===\n[title: B]\n',
      '[title: A]\n\n+++\n\n===\ncss: |\n  page { color: red }\n===\n[title: B]\n',
    ],
    [
      'page settings',
      '[title: A]\n+++\n---\nlayout: cover\n---\n[title: B]\n',
      '[title: A]\n\n+++\n\n---\nlayout: cover\n---\n\n[title: B]\n',
    ],
    ['CRLF', '[title: A]\r\n+++\r\n[title: B]\r\n', '[title: A]\r\n\r\n+++\r\n\r\n[title: B]\r\n'],
  ])('%s preserves meaning and is idempotent', (_name, source, expected) => {
    const result = format(source)
    expect(result).toBe(expected)
    expect(meaning(result)).toBe(meaning(source))
    expect(format(result)).toBe(result)
  })
  it('does not rewrite incomplete YAML or infer a missing close', () => {
    // An unclosed --- still belongs to the +++ above it, so no blank goes between them.
    const source = '[title: A]\n\n+++\n---\nlayout: cover\n'
    expect(format(source)).toBe(source)
  })
  it('preserves explicit empty pages and their separation', () => {
    const source = '+++\n\n+++\n\n[title: Third]\n'
    expect(format(source)).toBe(source)
    expect(meaning(format(source))).toBe(meaning(source))
  })
  it('places a blank before a comment without changing its bytes', () => {
    const source = '[title: A]\n+++\n; keep \n[title: B]\n'
    const result = format(source)
    expect(result).toContain('+++\n\n; keep \n[title: B]')
    expect(meaning(result)).toBe(meaning(source))
    expect(format(result)).toBe(result)
  })
  it('does not invent content after an end-of-file separator', () => {
    const source = '[title: A]\n+++'
    expect(format(source)).toBe('[title: A]\n\n+++')
  })
  it('does not add two blanks between an empty configured page and the next page', () => {
    const source = '+++\n---\nlayout: cover\n---\n+++\n\n[title: X]\n'
    const result = format(source)
    expect(result).toBe('+++\n\n---\nlayout: cover\n---\n\n+++\n\n[title: X]\n')
    expect(meaning(result)).toBe(meaning(source))
    expect(format(result)).toBe(result)
  })
  it('remains idempotent when adjacent page markers have different line endings', () => {
    const source = '+++\n---\nlayout: cover\n---\n+++\r\n\r\n[title: X]\r\n'
    const result = format(source)
    expect(meaning(result)).toBe(meaning(source))
    expect(format(result)).toBe(result)
    expect(result).toContain('---\n\r\n+++\r\n\r\n')
  })
})
