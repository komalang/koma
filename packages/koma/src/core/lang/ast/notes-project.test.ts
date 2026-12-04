import { expect, it, vi } from 'vitest'
import * as scanner from '../parser/lines'
import { readText, resolve } from '../text'
import { direct, directText, readThrough, resolveCopy } from './read.test-util'

it('LANG-004 LANG-012 LANG-013 projects closed and recovering speaker notes with one scan', () => {
  for (const fixture of [
    '"""\nPrivate 😀é\n---\nKept as notes\n"""\n[main: Public]\n',
    '"""\nUnfinished\n+++\n\n[main: Next]\n',
    '[notes: Not notes]\n[main: Public]\n',
    '[notes:\nUnfinished\n+++\n\n[main: Next]\n',
    '"""\n"""\n"""\nSecond note\n"""\n[main: Public]\n',
    '"""\n```text\n"""\n```\n"""\n[main: Public]\n',
  ])
    for (const nl of ['\n', '\r\n']) {
      const source = `\ufeff${fixture.replaceAll('\n', nl)}`
      const expected = direct(source),
        spy = vi.spyOn(scanner, 'scanLines')
      try {
        const result = readThrough(source)
        expect(spy).toHaveBeenCalledTimes(1)
        expect(result.written).toEqual(expected)
        expect(resolveCopy(result)).toEqual(resolve(structuredClone(expected)))
        expect(JSON.parse(JSON.stringify(result.syntax))).toEqual(result.syntax)
      } finally {
        spy.mockRestore()
      }
    }
})
it('LANG-013 resolves a one-use projection without exposing or copying a retained written tree', () => {
  const source = '===\nlayout: custom\n===\n[main:\n  Text\n]\n"""\nPrivate\n"""\n'
  const result = readText(source)
  expect(result).toEqual(directText(source))
  const layouts = { custom: { body: [5, 40, 90, 50] as [number, number, number, number] } }
  expect(resolve(result, layouts)).toEqual(directText(source, layouts))
  expect(resolve(result)).toEqual(directText(source))
})
