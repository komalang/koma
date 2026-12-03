import { readdir, readFile } from 'node:fs/promises'
import { expect, it } from 'vitest'
import { readText, resolve } from '../text'
import { directText, readThrough, resolveCopy } from './read.test-util'

function freeze(value: unknown): void {
  if (!value || typeof value !== 'object' || Object.isFrozen(value)) return
  for (const child of Object.values(value)) freeze(child)
  Object.freeze(value)
}

it('LANG-013 LANG-020 resolves a detached projection without changing frozen syntax or written nodes', () => {
  const source =
    '===\nlayout: custom\n===\n[title: 😀é]\n[main: **Text**]\n+++\n---\nskip: true\n---\n[unknown: preserved]\n'
  const document = readThrough(source)
  const snapshot = JSON.stringify(document)
  freeze(document)
  const layouts = {
    custom: {
      title: [5, 10, 90, 20] as [number, number, number, number],
      body: [5, 40, 90, 50] as [number, number, number, number],
    },
  }
  const a = resolveCopy(document, layouts)
  expect(a).toEqual(directText(source, layouts))
  expect(resolveCopy(document)).toEqual(directText(source))
  expect(resolveCopy(document, layouts)).toEqual(a)
  expect(JSON.stringify(document)).toBe(snapshot)
  // The returned projection keeps the legacy reader's repeat-resolution behavior too.
  expect(resolve(a)).toEqual(directText(source))
  a.settings.layout = 'changed output only'
  expect(document.written.settings.layout).toBe('custom')
  expect(document.pages).toHaveLength(2)
})

it('LANG-003 LANG-013 LANG-020 matches existing pages and semantics across bundled examples', async () => {
  const files = async (directory: string): Promise<string[]> =>
    (
      await Promise.all(
        (
          await readdir(directory, { withFileTypes: true })
        ).map(async (entry) => {
          const path = `${directory}/${entry.name}`
          return entry.isDirectory()
            ? files(path)
            : entry.isFile() && path.endsWith('.koma')
              ? [path]
              : []
        }),
      )
    ).flat()
  for (const path of await files('examples')) {
    const source = await readFile(path, 'utf8')
    const document = readThrough(source)
    expect(resolveCopy(document), path).toEqual(directText(source))
    expect(readText(source), path).toEqual(directText(source))
    for (const page of document.pages) {
      const written = page.written.src
      expect(written, path).toBeDefined()
      expect(page.syntax.body.start.offset, path).toBe(written?.body.from)
      // The legacy reader excludes the LF before the next delimiter; the Koma AST partitions exact source.
      expect(page.syntax.position.end.offset - (written?.to ?? 0), path).toBeLessThanOrEqual(1)
    }
  }
})

it('LANG-003 LANG-013 LANG-020 retains page projection and semantic parity during recovery and Unicode input', async () => {
  const fc = await import('fast-check')
  const chunks = [
    '---\n',
    '===\n',
    ':::\n',
    '# comment\n',
    '\n',
    'layout: content\n',
    'skip: true\n',
    'title: [broken:\n',
    '[main: 😀שלום é]\n',
    '[box:\n',
    ']\n',
    '"""\n',
    '```\n',
    '$$\n',
    '  ---\n',
    '; comment\n',
  ]
  fc.assert(
    fc.property(
      fc.array(fc.constantFrom(...chunks), { maxLength: 14 }),
      fc.boolean(),
      fc.boolean(),
      (parts, bom, crlf) => {
        const source = (bom ? '\ufeff' : '') + parts.join('').replaceAll('\n', crlf ? '\r\n' : '\n')
        const document = readThrough(source)
        expect(resolveCopy(document)).toEqual(directText(source))
        expect(readText(source)).toEqual(directText(source))
        for (const page of document.pages) {
          expect(page.syntax.body.start.offset).toBe(page.written.src?.body.from)
          expect(page.syntax.body.end.offset).toBeLessThanOrEqual(source.length)
          expect(page.syntax.body.start.offset).toBeLessThanOrEqual(page.syntax.body.end.offset)
        }
      },
    ),
    { numRuns: 500, seed: 20261107 },
  )
})
