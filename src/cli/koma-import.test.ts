// koma import of presentations: .koma, or .komadoc when pictures come along (CLI-017).
import { describe, expect, it } from 'vitest'
import {
  generatedPptx,
  minimalOdp,
  minimalPptx,
  odpContent,
  PNG,
  plannedPptx,
  slideXml,
} from '../import/readers/office-fixtures.test-util'
import { readKomaDoc } from '../io/public/komadoc'
import { run } from './koma'
import { env } from './koma.test-util'

const textOnly = () =>
  minimalPptx([
    {
      xml: slideXml(
        '<p:sp><p:nvSpPr><p:cNvPr id="2" name="T"/><p:cNvSpPr/><p:nvPr><p:ph type="title"/></p:nvPr></p:nvSpPr><p:spPr/><p:txBody><a:bodyPr/><a:p><a:r><a:t>Quiet Harbour</a:t></a:r></a:p></p:txBody></p:sp>',
        '<p:timing><p:tnLst><p:par/></p:tnLst></p:timing>',
      ),
    },
  ])

describe('CLI-017: koma import reads presentations', () => {
  it('CLI-017 IO-021: a deck with pictures is written as a .komadoc that koma check accepts', async () => {
    const pptx = await generatedPptx()
    const t = env({ 'deck.pptx': pptx.slice() })
    expect(await run(['import', 'deck.pptx', '-o', 'deck.komadoc', '--json'], t.e)).toBe(0)
    expect(JSON.parse(t.out())).toEqual({ file: 'deck.pptx', out: 'deck.komadoc' })
    expect(t.disk.get('deck.pptx')).toEqual(pptx)
    const packaged = t.disk.get('deck.komadoc')
    expect(packaged).toBeInstanceOf(Uint8Array)
    const opened = await readKomaDoc(packaged ?? new Uint8Array())
    // Its title placeholder fills the title slot, its body placeholder the body (IO-021).
    expect(opened.source).toContain('[title: Tide Pools]\n\n[main:\n  - Anemones')
    const picture = opened.assets.find((asset) => asset.path.endsWith('.png'))
    expect(picture?.bytes).toEqual(PNG)
    expect(opened.source).toContain(`](${picture?.path})`)
    expect(await run(['check', 'deck.komadoc', '--json'], t.e)).toBe(0)

    // Never replaced, and never written without a package for its pictures.
    expect(await run(['import', 'deck.pptx', '-o', 'deck.komadoc'], t.e)).toBe(2)
    for (const args of [
      ['import', 'deck.pptx'],
      ['import', 'deck.pptx', '-o', 'deck.koma'],
    ]) {
      const again = env({ 'deck.pptx': pptx.slice() })
      expect(await run(args, again.e), args.join(' ')).toBe(2)
      expect(again.err()).toContain('.komadoc')
      expect(again.disk.has('deck.koma')).toBe(false)
      expect(again.out()).toBe('')
    }
  })

  it('CLI-017 IO-021: a deck without pictures prints or writes .koma, warnings on stderr with their page', async () => {
    const t = env({ 'harbour.pptx': await textOnly() })
    expect(await run(['import', 'harbour.pptx'], t.e)).toBe(0)
    expect(t.out()).toContain('[title: Quiet Harbour]')
    expect(t.err()).toContain('harbour.pptx: page 1: warning: unsupported: Animations are left out')
    expect(await run(['import', 'harbour.pptx', '-o', 'harbour.koma'], t.e)).toBe(0)
    expect(t.text('harbour.koma')).toContain('[title: Quiet Harbour]')
    expect(await run(['check', 'harbour.koma'], t.e)).toBe(0)
  })

  it('CLI-017: an OpenDocument presentation with a picture goes into a package', async () => {
    const content = odpContent(
      '<draw:page><draw:frame svg:x="1cm" svg:y="1cm" svg:width="4cm" svg:height="4cm"><draw:image xlink:href="Pictures/lamp.png"/></draw:frame></draw:page>',
    )
    const t = env({ 'lamp.odp': await minimalOdp(content, { 'Pictures/lamp.png': PNG }) })
    expect(await run(['import', 'lamp.odp', '-o', 'lamp.komadoc'], t.e)).toBe(0)
    const opened = await readKomaDoc(t.disk.get('lamp.komadoc') ?? new Uint8Array())
    expect(opened.assets.map((asset) => asset.path)).toContain('assets/lamp.png')
    expect(await run(['check', 'lamp.komadoc'], t.e)).toBe(0)
  })

  it('CLI-017 IO-015: damaged, encrypted and misnamed files exit 2 and write nothing', async () => {
    const ole = new Uint8Array(512)
    ole.set([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1])
    const cases: [string, Uint8Array, string][] = [
      ['secret.pptx', ole, 'password-protected'],
      ['broken.pptx', new Uint8Array([0x50, 0x4b, 3, 4, 9, 9]), 'not a valid PowerPoint file'],
      ['notes.odp', new TextEncoder().encode('# not a presentation'), 'not a valid OpenDocument'],
    ]
    for (const [name, bytes, message] of cases) {
      const t = env({ [name]: bytes })
      expect(await run(['import', name, '-o', 'out.komadoc'], t.e), name).toBe(2)
      expect(t.err(), name).toContain(message)
      expect(t.disk.has('out.komadoc'), name).toBe(false)
    }
    const t = env({ 'deck.pptx': await textOnly() })
    expect(await run(['import', 'deck.pptx', '-o', 'deck.html'], t.e)).toBe(2)
  })

  it('IO-021: koma import plans the pages of a presentation, and koma check finds no errors', async () => {
    const t = env({ 'fen.pptx': await plannedPptx() })
    expect(await run(['import', 'fen.pptx', '-o', 'fen.komadoc'], t.e)).toBe(0)
    const { source } = await readKomaDoc(t.disk.get('fen.komadoc') ?? new Uint8Array())
    const pages = source.split('\n+++\n')
    expect(pages).toHaveLength(4)
    expect(pages[0]).toContain(
      '---\nlayout: cover\n---\n\n; author: Ada Fictional\n\n[title: Lantern Moths of Orrin Fen]\n\n[subtitle: A fictional field season]\n\n[authors: Ada Fictional]\n\n[date: 2031-03-03]',
    )
    expect(pages[1]).toContain(
      '[title: Two Shores]\n\n[main:\n  [col:\n    - Kelp\n    - Mussels\n  ]\n  [col:\n    - Coral\n    - Wrasse\n  ]\n]',
    )
    expect(pages[2]).toContain('[title: The Reef]\n\n[main:\n  ![A fictional reef](assets/')
    // Unsure of the last page's layout, the import keeps it in the flow and says so.
    expect(pages[3]).toBe('\n- Somewhere\n\n- Elsewhere\n')
    expect(t.err()).toContain('fen.pptx: page 4: warning: layout:')
    expect(await run(['check', 'fen.komadoc', '--json'], t.e)).toBe(0)
    const report = JSON.parse(t.out().trim().split('\n').at(-1) ?? '{}')
    expect(JSON.stringify(report)).not.toContain('"error"')
  })
})
