import JSZip from 'jszip'
import { describe, expect, it, vi } from 'vitest'
import { type KomaImporter, type LazyImporter, probe } from './importer'
import { ImportError, type ImportedDeck } from './ir'
import { BUNDLED_IMPORTERS, ImporterRegistry } from './registry'

const bytes = (text: string) => new TextEncoder().encode(text)
const empty = (id: string): ImportedDeck => ({
  format: { id },
  metadata: {},
  slides: [],
  assets: [],
  warnings: [],
})

/** A Markdown dialect that says so in its frontmatter, as Marp does: a stand-in for AGE-1041. */
const fencedSlides = (load: () => Promise<KomaImporter>): LazyImporter => ({
  id: 'fenced-slides',
  label: 'Fenced slides',
  extensions: ['.md'],
  detect: (look) => /^fenced-slides:\s*true\s*$/m.test(look.frontmatter() ?? ''),
  load,
})

/** An archive format told apart by an entry it lists, as PowerPoint is: a stand-in for AGE-1042. */
const deckArchive: KomaImporter = {
  id: 'deck-archive',
  label: 'Deck archive',
  extensions: ['.deckz'],
  detect: (look) => !!look.zipEntries()?.includes('deck/main.xml'),
  read: async () => empty('deck-archive'),
}

async function archive(names: string[]): Promise<Uint8Array> {
  const zip = new JSZip()
  for (const name of names) zip.file(name, 'fictional')
  return zip.generateAsync({ type: 'uint8array' })
}

describe('IO-010: the registry finds the importer for a file', () => {
  it('IO-010 IO-013 IO-014: Markdown and the presentations are bundled; Markdown is taken by its extension when the bytes are text', async () => {
    const importers = new ImporterRegistry()
    expect(BUNDLED_IMPORTERS.map((entry) => entry.id)).toEqual([
      'markdown',
      'marp',
      'slidev',
      'quarto',
      'pptx',
      'odp',
    ])
    expect(importers.byName('Talk.MARKDOWN')?.id).toBe('markdown')
    expect(importers.byName('talk.koma')).toBeUndefined()
    expect(importers.detect({ name: 'talk.md', bytes: bytes('# Fictional\n') })?.id).toBe(
      'markdown',
    )
    expect(importers.detect({ name: 'empty.md', bytes: new Uint8Array() })?.id).toBe('markdown')
    // A ZIP archive, binary data or broken UTF-8 named .md is not Markdown.
    const zipped = await archive(['a.txt'])
    for (const data of [zipped, new Uint8Array([0x23, 0, 0x41]), new Uint8Array([0xff, 0xfe])])
      expect(importers.detect({ name: 'talk.md', bytes: data })).toBeUndefined()
    expect(importers.detect({ name: 'talk.txt', bytes: bytes('# Fictional\n') })).toBeUndefined()
  })

  it('IO-010: the probe reads magic bytes, frontmatter and ZIP entries only when asked', async () => {
    const look = probe({ name: 'a/b/Deck.Final.MD', bytes: bytes('﻿---\ntheme: x\n---\n# A\n') })
    expect(look.extension).toBe('.md')
    expect(look.startsWith([0xef, 0xbb, 0xbf])).toBe(true)
    expect(look.frontmatter()).toBe('theme: x')
    expect(look.zipEntries()).toBeUndefined()
    const zipped = probe({
      name: 'x.deckz',
      bytes: await archive(['deck/main.xml', 'media/a.png']),
    })
    expect(zipped.zipEntries()).toEqual(['deck/', 'deck/main.xml', 'media/', 'media/a.png'])
    expect(zipped.text()).toBeUndefined()
    expect(probe({ name: '.md', bytes: new Uint8Array() }).extension).toBe('')
  })

  it('IO-010: a more particular format written inside another is tried first, then the general one', async () => {
    const read = vi.fn(async () => empty('fenced-slides'))
    const loaded: KomaImporter = {
      id: 'fenced-slides',
      label: 'Fenced slides',
      extensions: ['.md'],
      detect: () => true,
      read,
    }
    const load = vi.fn(async () => loaded)
    const importers = new ImporterRegistry()
    importers.register(fencedSlides(load))
    const marked = { name: 'talk.md', bytes: bytes('---\nfenced-slides: true\n---\n# A\n') }
    const plain = { name: 'talk.md', bytes: bytes('# A\n') }
    expect(importers.detect(marked)?.id).toBe('fenced-slides')
    expect(importers.detect(plain)?.id).toBe('markdown')
    // Tier 2: described up front, loaded once, and only when a file it detects is read.
    expect(load).not.toHaveBeenCalled()
    expect((await importers.read(marked)).format.id).toBe('fenced-slides')
    await importers.read(marked)
    expect(load).toHaveBeenCalledTimes(1)
    expect(read).toHaveBeenCalledTimes(2)
    expect((await importers.read(plain)).format).toEqual({ id: 'markdown', variant: 'commonmark' })
    expect(load).toHaveBeenCalledTimes(1)
  })

  it('IO-010: an archive format is told apart by the entries it lists', async () => {
    const importers = new ImporterRegistry()
    importers.register(deckArchive)
    const input = { name: 'renamed.bin', bytes: await archive(['deck/main.xml']) }
    expect(importers.detect(input)?.id).toBe('deck-archive')
    expect(
      importers.detect({ name: 'x.deckz', bytes: await archive(['other.xml']) }),
    ).toBeUndefined()
    expect((await importers.read(input)).format.id).toBe('deck-archive')
  })

  it('IO-010: an id is registered once, an unknown file or variant is refused with its reason', async () => {
    const importers = new ImporterRegistry()
    expect(() => importers.register({ ...deckArchive, id: 'markdown' })).toThrow(/registered/)
    await expect(importers.read({ name: 'a.pdf', bytes: bytes('%PDF') })).rejects.toMatchObject({
      reason: 'unsupported-format',
    })
    await expect(
      importers.read({ name: 'a.md', bytes: bytes('x') }, { from: 'textile' }),
    ).rejects.toBeInstanceOf(ImportError)
    await expect(
      importers.read({ name: 'a.md', bytes: bytes('x') }, { from: 'textile' }),
    ).rejects.toMatchObject({ reason: 'bad-option' })
    const renamed = new ImporterRegistry([
      fencedSlides(async () => ({ ...deckArchive, id: 'other' })),
    ])
    await expect(
      renamed.read({ name: 'a.md', bytes: bytes('x') }, { importer: 'fenced-slides' }),
    ).rejects.toThrow(/loaded as other/)
  })

  it('IO-011: a reader gets a copy, so the input is never changed', async () => {
    const scribbler: KomaImporter = {
      ...deckArchive,
      id: 'scribbler',
      extensions: ['.scr'],
      detect: (look) => look.extension === '.scr',
      async read(input) {
        input.bytes.fill(0)
        return empty('scribbler')
      },
    }
    const importers = new ImporterRegistry([scribbler])
    const input = { name: 'a.scr', bytes: bytes('fictional bytes') }
    const before = input.bytes.slice()
    await importers.read(input)
    expect(input.bytes).toEqual(before)
  })
})
