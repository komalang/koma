import { expect, it } from 'vitest'
import type { DocumentSnapshot } from './document'
import { withoutFrozenTheme, withoutFrozenThemeFiles } from './frozen-theme.test-util'
import { readKomaDoc, writeKomaDoc } from './komadoc'
import { relocateKomaDoc } from './komadoc-relocate'

it('changes only a package copy of a figure, a CSV table and a Markdown image', async () => {
  const source =
    '[figure #plot src="figs/a.svg": Figure]\n[table src="data/results.csv": Caption]\n\n+++\n\n[main:\n  ![Alt](figs/a.svg)\n]\n'
  const snapshot: DocumentSnapshot = {
    text: source,
    syntax: 'koma',
    assets: [
      { path: 'figs/a.svg', bytes: new Uint8Array([1]), mediaType: 'image/svg+xml' },
      {
        path: 'data/results.csv',
        bytes: new TextEncoder().encode('a,b\n1,2'),
        mediaType: 'text/csv',
      },
    ],
  }
  const prepared = relocateKomaDoc(snapshot)
  expect(snapshot.text).toBe(source)
  expect(snapshot.assets?.[0]?.path).toBe('figs/a.svg')
  expect(prepared.snapshot.text).toContain('src="assets/imported/figs/a.svg"')
  expect(prepared.snapshot.text).toContain('src="assets/imported/data/results.csv"')
  expect(prepared.snapshot.text).toContain('![Alt](assets/imported/figs/a.svg)')
  const result = await readKomaDoc(await writeKomaDoc(prepared.snapshot, prepared.approved))
  expect(withoutFrozenTheme(result.source)).toBe(prepared.snapshot.text)
  expect(
    withoutFrozenThemeFiles(result.assets)
      .map((asset) => asset.path)
      .sort(),
  ).toEqual(['assets/imported/data/results.csv', 'assets/imported/figs/a.svg'])
})

it('avoids collisions with pre-existing assets and refuses a missing original', () => {
  const snapshot: DocumentSnapshot = {
    text: '[figure src="figs/a.svg": ]',
    syntax: 'koma',
    assets: [
      { path: 'figs/a.svg', bytes: new Uint8Array([1]), mediaType: 'image/svg+xml' },
      {
        path: 'assets/imported/figs/a.svg',
        bytes: new Uint8Array([2]),
        mediaType: 'image/svg+xml',
      },
    ],
  }
  const prepared = relocateKomaDoc(snapshot)
  expect(prepared.snapshot.text).toContain('assets/imported-2/figs/a.svg')
  expect(prepared.snapshot.assets?.map((asset) => asset.path)).toEqual([
    'assets/imported-2/figs/a.svg',
  ])
  expect(() => relocateKomaDoc({ text: '[figure src="missing.svg": ]', syntax: 'koma' })).toThrow(
    'Missing',
  )
})

it('refuses dependencies whose relocation is not yet implemented', () => {
  expect(() =>
    relocateKomaDoc({
      text: '===\ntheme: ./themes/custom/theme.koma\n===\n[title: T]',
      syntax: 'koma',
    }),
  ).toThrow('External theme')
  expect(() =>
    relocateKomaDoc({
      text: '===\ncss: |\n  figure { background: url(assets/bg.png) }\n===\n[title: T]',
      syntax: 'koma',
    }),
  ).toThrow('Missing or unsupported referenced resource')
})

it('keeps the selected PDF page and original PDF bytes in the package', async () => {
  const pdf = new Uint8Array([1, 2, 3])
  const source = '[figure src="figs/plot.pdf#page=2": ]'
  const original: DocumentSnapshot = {
    text: source,
    syntax: 'koma',
    assets: [{ path: 'figs/plot.pdf', bytes: pdf, mediaType: 'application/pdf' }],
  }
  const read = await readKomaDoc(await writeKomaDoc(original))
  expect(original.text).toBe(source)
  expect(read.source).toContain('assets/imported/figs/plot.pdf#page=2')
  expect(withoutFrozenThemeFiles(read.assets)).toEqual([
    { path: 'assets/imported/figs/plot.pdf', bytes: pdf },
  ])
})

it('refuses unsupported CSS image declarations without changing source', async () => {
  const source =
    '===\ncss: |\n  /* keep */\n  figure { background: url("figs/a.svg"); color: red }\n  figure { mask: url(figs/a.svg) }\n===\n[title: url(not-a-file)]\n\n+++\n\n[title: Page]\n'
  const original: DocumentSnapshot = {
    text: source,
    syntax: 'koma',
    assets: [{ path: 'figs/a.svg', bytes: new Uint8Array([1]), mediaType: 'image/svg+xml' }],
  }
  await expect(writeKomaDoc(original)).rejects.toThrow('Unsupported CSS image declaration')
  expect(original.text).toBe(source)
})

it('does not mistake source text and CSS strings or comments for resource references', async () => {
  const source =
    '===\ncss: |\n  /* url(no.png) */\n  figure { color: red; content: "url(no.png)" }\n===\n[title: url(no.png)]\n'
  expect(
    withoutFrozenTheme(
      (await readKomaDoc(await writeKomaDoc({ text: source, syntax: 'koma' }))).source,
    ),
  ).toBe(source)
})

it('rejects unknown CSS resource syntax rather than losing or fetching dependencies', async () => {
  for (const css of [
    'figure { background: image-set("figs/a.svg" 1x) }',
    '@import "other.css";',
    'figure { background: url(https://example.test/a.png) }',
    'figure { background: var(--bg, url(figs/a.svg)) }',
    'figure { background: url(data:image/png;base64,AA==) }',
    'figure { background: u\\72l(figs/a.svg) }',
  ]) {
    await expect(
      writeKomaDoc({
        text: `===\ncss: |\n  ${css.replaceAll('\n', '\n  ')}\n===\n[title: T]`,
        syntax: 'koma',
      }),
    ).rejects.toThrow()
  }
})

it('CLI-014 TBL-007: a [table] without src wraps a Markdown table and refers to no resource', () => {
  const forms = [
    '[table:\n| a | b |\n| --- | --- |\n| 1 | 2 |\n]\n',
    '[table widths=(1, 2):\nCaption of the table\n\n| a | b |\n| --- | --- |\n| 1 | 2 |\n\nValues are fictional.\n\nA second note.\n]\n',
    '[title: T]\n\n+++\n\n[main:\n  [table:\n  | a | b |\n  | --- | --- |\n  | 1 | 2 |\n  ]\n]\n',
  ]
  for (const text of forms) {
    const prepared = relocateKomaDoc({ text, syntax: 'koma', assets: [] })
    expect(prepared.snapshot.text).toBe(text)
    expect(prepared.approved).toEqual([])
  }
  // Beside a referenced table, only the referenced one is a resource.
  const mixed = relocateKomaDoc({
    text: '[table:\n| a |\n| --- |\n| 1 |\n]\n\n[table src="data.csv": Caption\n\nA note.]\n',
    syntax: 'koma',
    assets: [{ path: 'data.csv', bytes: new TextEncoder().encode('a\n1'), mediaType: 'text/csv' }],
  })
  expect(mixed.snapshot.text).toContain('src="assets/imported/data.csv"')
  expect(mixed.snapshot.assets?.map((asset) => asset.path)).toEqual(['assets/imported/data.csv'])
})

it('CLI-014: a missing or unsupported resource is always named, never left empty', () => {
  const refusal = (text: string) => {
    try {
      relocateKomaDoc({ text, syntax: 'koma' })
    } catch (error) {
      return (error as Error).message
    }
    return ''
  }
  expect(refusal('[table src="data/missing.csv": Caption]')).toBe(
    'Missing or unsupported referenced resource: data/missing.csv',
  )
  expect(refusal('[figure src="": ]')).toBe(
    'Missing or unsupported referenced resource: an empty path in [figure]',
  )
  expect(refusal('[table src="": Caption]')).toMatch(/: an empty path in \[table\]$/)
})

it('LANG-034 CLI-014: a figure’s picture is relocated on its [image], and an [image] alone too', () => {
  const source =
    '[figure #plot:\n  [image src="figs/a.svg":]\n  Figure\n]\n[image x=10% src="figs/b.svg":]\n'
  const asset = (path: string) => ({
    path,
    bytes: new Uint8Array([1]),
    mediaType: 'image/svg+xml',
  })
  const prepared = relocateKomaDoc({
    text: source,
    syntax: 'koma',
    assets: [asset('figs/a.svg'), asset('figs/b.svg')],
  })
  expect(prepared.snapshot.text).toBe(
    source
      .replace('figs/a.svg', 'assets/imported/figs/a.svg')
      .replace('figs/b.svg', 'assets/imported/figs/b.svg'),
  )
})
