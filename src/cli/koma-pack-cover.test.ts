// `koma pack` keeps a package's cover and draws one only when asked (KDOC-013).
import { describe, expect, it } from 'vitest'
import { readKomaDoc, writeKomaDoc } from '../io/public/komadoc'
import { testPng } from '../io/public/komadoc-preview.test-util'
import type { ExportJob } from './browser'
import { run } from './koma'
import { env } from './koma.test-util'

const SOURCE = '[title: Tide Pools]\n'
const OLD_COVER = testPng(64, 36)
const NEW_COVER = testPng(640, 360)
const same = (a: Uint8Array | undefined, b: Uint8Array | undefined) =>
  !!a && !!b && a.length === b.length && a.every((byte, at) => byte === b[at])

const packaged = (cover?: Uint8Array) =>
  writeKomaDoc({ text: SOURCE, syntax: 'koma' }, [], undefined, false, false, cover)

/** A browser that draws `png` for every page asked for, and keeps the jobs. */
const drawing = (png: Uint8Array) => {
  const jobs: ExportJob[] = []
  return {
    jobs,
    exportDeck: async (job: ExportJob) => {
      jobs.push(job)
      return { pictures: [{ page: 1, png }], count: 1, findings: [] }
    },
  }
}

describe('KDOC-013 koma pack and the cover', () => {
  it('KDOC-013 keeps a valid cover of a package it packs again, drawing nothing', async () => {
    const t = env({ 'talk.komadoc': await packaged(OLD_COVER) })
    const browser = drawing(NEW_COVER)
    expect(await run(['pack', 'talk.komadoc', '-o', 'copy.komadoc'], { ...t.e, ...browser })).toBe(
      0,
    )
    expect(browser.jobs).toEqual([])
    const copy = await readKomaDoc(t.disk.get('copy.komadoc') as Uint8Array)
    expect(same(copy.preview, OLD_COVER)).toBe(true)
    // A package without a cover gets none.
    const bare = env({ 'talk.komadoc': await packaged() })
    expect(await run(['pack', 'talk.komadoc', '-o', 'copy.komadoc'], bare.e)).toBe(0)
    expect((await readKomaDoc(bare.disk.get('copy.komadoc') as Uint8Array)).preview).toBeUndefined()
  })

  it('KDOC-013 adds no cover to a .koma source unless --cover asks for one', async () => {
    const covers: (Uint8Array | undefined)[] = []
    const t = env({ 'talk.koma': SOURCE })
    const e = {
      ...t.e,
      packageDeck: async (_file: string, text: string, _version: string, preview?: Uint8Array) => {
        covers.push(preview)
        return writeKomaDoc({ text, syntax: 'koma' }, [], undefined, false, false, preview)
      },
    }
    expect(await run(['pack', 'talk.koma', '-o', 'plain.komadoc'], e)).toBe(0)
    expect(covers).toEqual([undefined])
    const browser = drawing(NEW_COVER)
    expect(
      await run(['pack', 'talk.koma', '-o', 'cover.komadoc', '--cover'], { ...e, ...browser }),
    ).toBe(0)
    expect(browser.jobs).toMatchObject([{ to: 'png', pages: [1], width: 640 }])
    const copy = await readKomaDoc(t.disk.get('cover.komadoc') as Uint8Array)
    expect(same(copy.preview, NEW_COVER)).toBe(true)
  })

  it('KDOC-013 --cover packs without a new cover when it cannot draw one, and says so', async () => {
    // No browser: the package keeps its old cover.
    const t = env({ 'talk.komadoc': await packaged(OLD_COVER) })
    expect(await run(['pack', 'talk.komadoc', '-o', 'copy.komadoc', '--cover'], t.e)).toBe(0)
    expect(t.err()).toContain('no cover written')
    const copy = await readKomaDoc(t.disk.get('copy.komadoc') as Uint8Array)
    expect(same(copy.preview, OLD_COVER)).toBe(true)
    // A drawing too large to be a cover is not written.
    const large = env({ 'talk.komadoc': await packaged() })
    expect(
      await run(['pack', 'talk.komadoc', '-o', 'copy.komadoc', '--cover'], {
        ...large.e,
        ...drawing(testPng(1280, 720)),
      }),
    ).toBe(0)
    expect(large.err()).toContain('no cover written')
    expect(
      (await readKomaDoc(large.disk.get('copy.komadoc') as Uint8Array)).preview,
    ).toBeUndefined()
  })

  it('KDOC-013 refuses --browser without --cover', async () => {
    const t = env({ 'talk.komadoc': await packaged() })
    expect(
      await run(
        ['pack', 'talk.komadoc', '-o', 'copy.komadoc', '--browser', '/fictional/browser'],
        t.e,
      ),
    ).toBe(2)
    expect(t.disk.has('copy.komadoc')).toBe(false)
  })
})
