// koma on .komadoc packages: check, format, edit and export keep the archive (CLI-001, CLI-004).
import JSZip from 'jszip'
import { describe, expect, it } from 'vitest'
import { withoutFrozenTheme, withoutFrozenThemeFiles } from '../io/public/frozen-theme.test-util'
import { readKomaDoc, writeKomaDoc } from '../io/public/komadoc'
import type { ExportJob } from './browser'
import { run } from './koma'
import { env, sha } from './koma.test-util'

describe('koma, the command line (ADR-0019)', () => {
  it('CLI-001: refuses invalid packages and unsupported commands without changing any bytes', async () => {
    const zip = new JSZip()
    zip.file('Content.textbundle/text.koma', '\n[title  : Fictional]\n')
    zip.file('Content.textbundle/info.json', '{"version":2,"type":"example.koma"}')
    const original = await zip.generateAsync({ type: 'uint8array', compression: 'STORE' })
    for (const args of [
      ['export', 'fixture.komadoc', '--to', 'png', '-o', 'images'],
      ['export', 'fixture.komadoc', '-o', 'deck.html'],
      ['theme', 'freeze', 'fixture.komadoc'],
    ]) {
      const t = env({ 'fixture.komadoc': original.slice() })
      let usedHost = false
      const status = await run(args, {
        ...t.e,
        exportDeck: async () => {
          usedHost = true
          throw Error('Unexpected export')
        },
        freezeTheme: async () => {
          usedHost = true
          throw Error('Unexpected freeze')
        },
      })
      expect(status, args.join(' ')).toBe(2)
      expect(t.disk.get('fixture.komadoc'), args.join(' ')).toEqual(original)
      expect(t.err(), args.join(' ')).toContain('.komadoc')
      expect(usedHost, args.join(' ')).toBe(false)
    }
    const t = env()
    expect(await run(['new', 'new.KOMADOC'], t.e)).toBe(2)
    expect(t.disk.has('new.KOMADOC')).toBe(false)
  })

  it('checks a package source without modifying the archive or claiming resources were checked', async () => {
    const original = await writeKomaDoc({ text: '[title: Fictional]\n', syntax: 'koma' })
    const t = env({ 'fixture.komadoc': original.slice() })
    expect(await run(['check', 'fixture.komadoc', '--json'], t.e)).toBe(0)
    const report = JSON.parse(t.out())
    expect(report.digest).toBe(sha(original))
    expect(report.findings).toContainEqual({
      level: 'note',
      code: 'package-resources-unchecked',
      detail: 'Package resource references and rendered layout were not checked',
      advice: 'run koma check --layout to check them',
    })
    expect(t.disk.get('fixture.komadoc')).toEqual(original)
    const unclosed = new JSZip()
    unclosed.file(
      'Content.textbundle/info.json',
      JSON.stringify({ version: 2, type: 'com.github.amachino.koma' }),
    )
    unclosed.file('Content.textbundle/text.koma', '[box: unclosed')
    unclosed.folder('Content.textbundle/assets')
    const unclosedBytes = await unclosed.generateAsync({ type: 'uint8array' })
    const badSource = env({ 'unclosed.komadoc': unclosedBytes.slice() })
    expect(await run(['check', 'unclosed.komadoc', '--json'], badSource.e)).toBe(1)
    expect(
      JSON.parse(badSource.out()).findings.some(
        (f: { code: string }) => f.code === 'unclosed-element',
      ),
    ).toBe(true)
    expect(badSource.disk.get('unclosed.komadoc')).toEqual(unclosedBytes)
    const themed = new JSZip()
    themed.file(
      'Content.textbundle/info.json',
      JSON.stringify({ version: 2, type: 'com.github.amachino.koma' }),
    )
    themed.file(
      'Content.textbundle/text.koma',
      '===\ntheme: ./assets/themes/a/theme.koma\n===\n+++\n---\nlayout: pair\n---\n[title: Test]\n',
    )
    themed.folder('Content.textbundle/assets')
    const themedSource = env({
      'themed.komadoc': await themed.generateAsync({ type: 'uint8array' }),
    })
    expect(await run(['check', 'themed.komadoc', '--json'], themedSource.e)).toBe(1)
    expect(themedSource.out()).toContain('package themes are not yet resolved')
    expect(themedSource.out()).not.toContain('run check --layout')
    const invalid = env({ 'bad.komadoc': new Uint8Array([1, 2, 3]) })
    expect(await run(['check', 'bad.komadoc'], invalid.e)).toBe(2)
    expect(invalid.disk.get('bad.komadoc')).toEqual(new Uint8Array([1, 2, 3]))
    expect(invalid.err()).toContain('not a valid .komadoc package')
    const unsupported = env({ 'fixture.komadoc': original.slice() })
    expect(await run(['check', 'fixture.komadoc', '--layout'], unsupported.e)).toBe(2)
    expect(unsupported.disk.get('fixture.komadoc')).toEqual(original)
  })

  it('formats package source while preserving metadata and assets, and detects conflicts', async () => {
    const input = await writeKomaDoc(
      {
        text: '[title  :  Fictional]\n',
        syntax: 'koma',
        format: { bom: true, ending: '\r\n' },
        assets: [
          { path: 'assets/extra.csv', bytes: new Uint8Array([1, 2]), mediaType: 'text/csv' },
        ],
      },
      [],
      { version: 2, type: 'com.github.amachino.koma', 'org.example': { keep: true } },
      true,
    )
    const preview = env({ 'doc.komadoc': input.slice() })
    expect(await run(['format', 'doc.komadoc'], preview.e)).toBe(1)
    expect(preview.out()).toContain('doc.komadoc: not in the standard form')
    expect(preview.disk.get('doc.komadoc')).toEqual(input)
    const check = env({ 'doc.komadoc': input.slice() })
    expect(await run(['format', 'doc.komadoc', '--json'], check.e)).toBe(1)
    expect(JSON.parse(check.out())).toMatchObject({ changed: true, digest: sha(input) })
    expect(check.disk.get('doc.komadoc')).toEqual(input)
    const write = env({ 'doc.komadoc': input.slice() })
    expect(await run(['format', 'doc.komadoc', '--write'], write.e)).toBe(0)
    const saved = await readKomaDoc(write.disk.get('doc.komadoc') as Uint8Array)
    expect(withoutFrozenTheme(saved.source)).toBe('\uFEFF[title:  Fictional]\r\n')
    expect(saved.info['org.example']).toEqual({ keep: true })
    expect(saved.assets[0]?.bytes).toEqual(new Uint8Array([1, 2]))
    const again = write.disk.get('doc.komadoc')?.slice()
    expect(await run(['format', 'doc.komadoc', '--write'], write.e)).toBe(0)
    expect(write.disk.get('doc.komadoc')).toEqual(again)
    // check --write writes the same standard form inside the package, and keeps the rest.
    const checked = env({ 'doc.komadoc': input.slice() })
    expect(await run(['check', 'doc.komadoc', '--write'], checked.e)).toBe(0)
    const fixed = await readKomaDoc(checked.disk.get('doc.komadoc') as Uint8Array)
    expect(withoutFrozenTheme(fixed.source)).toBe('\uFEFF[title:  Fictional]\r\n')
    expect(fixed.info['org.example']).toEqual({ keep: true })
    const conflict = env({ 'doc.komadoc': input.slice() })
    const read = conflict.e.read
    let reads = 0
    const external = new Uint8Array([9, 8, 7])
    conflict.e.read = (path) => {
      if (++reads === 2) conflict.disk.set(path, external)
      return read(path)
    }
    expect(await run(['format', 'doc.komadoc', '--write', '--json'], conflict.e)).toBe(1)
    expect(conflict.disk.get('doc.komadoc')).toEqual(external)
    expect(JSON.parse(conflict.out()).reason).toBe('digest-mismatch')
  })

  it('CLI-004: formats inside a package without replacing its assets', async () => {
    const image = new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"/>')
    const input = await writeKomaDoc(
      {
        text: '[main:\nKeep]\n',
        syntax: 'koma',
        format: { bom: true, ending: '\r\n' },
        assets: [{ path: 'assets/keep.svg', bytes: image, mediaType: 'image/svg+xml' }],
      },
      [],
      undefined,
      true,
    )
    const state = env({ 'doc.komadoc': input })
    expect(await run(['format', 'doc.komadoc', '--write'], state.e)).toBe(0)
    const saved = await readKomaDoc(state.disk.get('doc.komadoc') as Uint8Array)
    expect(withoutFrozenTheme(saved.source)).toBe('\uFEFF[main:\r\n  Keep\r\n]\r\n')
    expect(saved.assets.find((asset) => asset.path === 'assets/keep.svg')?.bytes).toEqual(image)
  })

  it('passes only captured package assets to export and never replaces the input package', async () => {
    const input = await writeKomaDoc({
      text: '[title: Fictional]\n[table src="assets/data.csv": Caption]\n',
      syntax: 'koma',
      assets: [
        {
          path: 'assets/data.csv',
          bytes: new TextEncoder().encode('x,y\n1,2'),
          mediaType: 'text/csv',
        },
      ],
    })
    const t = env({ 'doc.komadoc': input.slice() })
    let captured: ExportJob | undefined
    const e = {
      ...t.e,
      exportDeck: async (job: ExportJob) => {
        captured = job
        return { bytes: new TextEncoder().encode('test html') }
      },
    }
    expect(await run(['export', 'doc.komadoc', '-o', 'out.html'], e)).toBe(0)
    expect(
      withoutFrozenThemeFiles(captured?.packageAssets ?? []).map((asset) => asset.path),
    ).toEqual(['assets/data.csv'])
    expect(t.disk.get('doc.komadoc')).toEqual(input)
    expect(t.text('out.html')).toBe('test html')
    expect(await run(['export', 'doc.komadoc', '-o', './doc.komadoc', '--force'], e)).toBe(2)
    expect(t.disk.get('doc.komadoc')).toEqual(input)
  })

  it('CLI-001: refuses ZIP or invalid UTF-8 source even under a .koma name', async () => {
    const zip = new JSZip()
    zip.file('text.koma', '\n[title  : Fictional]\n')
    const original = await zip.generateAsync({ type: 'uint8array', compression: 'STORE' })
    const invalid = new Uint8Array([...new TextEncoder().encode('[title  : Fictional]\n'), 0xff])
    for (const bytes of [original, invalid]) {
      const t = env({ 'fixture.koma': bytes.slice() })
      expect(await run(['format', 'fixture.koma', '--write'], t.e)).toBe(2)
      expect(await run(['check', 'fixture.koma', '--write'], t.e)).toBe(2)
      expect(t.disk.get('fixture.koma')).toEqual(bytes)
    }
  })
})
