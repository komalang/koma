import { describe, expect, it } from 'vitest'
import { importMarkdownMarks } from '../core/notes/external-markdown-marks'
import { emitKoma } from './emit'
import { detectMarkdownDialect, MARKDOWN_DIALECTS, markdownImporter } from './markdown'
import { bundledImporters } from './registry'

const bytes = (text: string) => new TextEncoder().encode(text)

/** Fictional Markdown in each shape the importer met before the import layer. */
const FIXTURES = [
  '# Harbour Survey\n\n_Draft_ by the __tide club__.\n',
  '﻿__Word__ and [note]{.underline}\r\n',
  '| Pool | Count |\n| --- | --- |\n| _North_ | 12 |\n',
  'A ~~gone~~ word and - [x] done\n- [ ] open\n',
  '; leading semicolon\n\n---\n\n$x$ and `__code__` and ==mark==\n',
  '```sh\n__kept__\n```\n\n![Fig](img/pool.png) and ![Map](maps/bay.svg)\n',
  'log_{file} ^{literal} and {.tag: note}\rlone CR\r',
  'no final newline _here_',
  '',
]

describe('CLI-004, IO-010: Markdown reads through the import layer exactly as before', () => {
  it.each(FIXTURES.map((source) => [source]))(
    'CLI-004: %j emits the same bytes as the translator alone, in every dialect',
    async (source) => {
      for (const from of [undefined, ...MARKDOWN_DIALECTS]) {
        const dialect = from ?? detectMarkdownDialect(source)
        const before = importMarkdownMarks(source, dialect)
        const reading = bundledImporters().read(
          { name: 'talk.md', bytes: bytes(source) },
          from ? { from } : {},
        )
        if (before === undefined) {
          await expect(reading).rejects.toMatchObject({
            reason: 'unsupported-typography',
            variant: dialect,
          })
          continue
        }
        const deck = await reading
        expect(deck.format).toEqual({ id: 'markdown', variant: dialect })
        expect(emitKoma(deck).source).toBe(before)
      }
    },
  )

  it('IO-012: each linked picture is a warning, since its file is not carried', async () => {
    const deck = await markdownImporter.read({
      name: 'talk.md',
      bytes: bytes(FIXTURES[5] ?? ''),
    })
    expect(deck.warnings.map(({ kind, page }) => ({ kind, page }))).toEqual([
      { kind: 'linked-image', page: undefined },
      { kind: 'linked-image', page: undefined },
    ])
    expect(deck.warnings[0]?.summary).toContain('img/pool.png')
    expect(deck.assets).toEqual([])
  })

  it('IO-010: bytes that are not UTF-8 are refused before any translation', async () => {
    await expect(
      markdownImporter.read({ name: 'talk.md', bytes: new Uint8Array([0xff, 0xfe, 0x41]) }),
    ).rejects.toMatchObject({ reason: 'unreadable' })
  })
})
