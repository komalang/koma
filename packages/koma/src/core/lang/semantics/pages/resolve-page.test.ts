import { expect, it } from 'vitest'
import { astProjectScan } from '../../ast/scan'
import { parseKoma } from '../../parser'
import { KOMA_UNDERSCORES } from '../../parser/markdown/markdown'
import { yamlDecoder } from '../../parser/yaml-blocks'
import { projectWritten, resolve, resolveContext } from '../../text'
import { projectPage } from '../project-page'
import { readKomaTheme } from './koma-theme'
import { resolvePage } from './resolve-page'

const theme = readKomaTheme(
  '===\ntitle: Demo\ntags:\n  lab-theorem: {extends: box}\n===\n+++\n---\nlayout: pair\n---\n[lab-theorem slot=left x=10% y=20% w=40% h=60%: Sample]\n',
)

it('LANG-006 LANG-010 LANG-025 LANG-031 INS-010 resolves each page alone as the whole deck does', () => {
  const source = [
    '===',
    'title: Talk',
    'logo: mark.png',
    'functions:',
    '  g(x): x*2',
    '  k(x): x +',
    '===',
    '---',
    'layout: pair',
    '---',
    '[title: One]',
    '[box slot=left: L1]',
    '[box slot=left: L2]',
    '[box #a: A]',
    '[left]',
    '[mystery-tag: M]',
    '[curve f=g(x):]',
    '+++',
    '---',
    'logo-alt: Mark',
    '---',
    '[title:',
    '[box: a]',
    '[box: b]',
    ']',
    'Text with a note.[^1]',
    '',
    '[^1]: The note.',
    '[line from=#a to=#b:]',
    '[lab-theorem: T]',
    '+++',
    '[box #b rotate=10: [box rotate=5: B]]',
    '[curve f=h(x):]',
  ].join('\n')
  for (const written of [source, source.replaceAll('\n', '\r\n')]) {
    const scan = astProjectScan(written, parseKoma(written))
    const whole = resolve(projectWritten(written, scan), theme.komaLayouts, theme.komaTags, true)
    // Last page first, each from a projection and a context of its own: nothing passes between.
    const alone = [...scan.pages.entries()]
      .reverse()
      .map(([index, part]) => {
        const page = projectPage(written, part, {
          first: index === 0,
          underscores: KOMA_UNDERSCORES,
          decode: yamlDecoder(written),
        })
        const context = resolveContext(
          projectWritten(written, scan),
          theme.komaLayouts,
          theme.komaTags,
        )
        return { node: page.node, ...resolvePage(page.node, page.names, context) }
      })
      .reverse()
    expect(alone.map((page) => page.node)).toEqual(whole.tree.children)
    const codes = new Set(
      alone
        .flatMap((page) => [...page.unknownTags, ...page.nameText, ...page.findings])
        .map((finding) => finding.code),
    )
    for (const code of [
      'unknown-tag',
      'name-without-colon',
      'complex-title-content',
      'unknown-target',
      'unsupported-rotation',
      'bad-value',
    ])
      expect(codes).toContain(code)
    // In order: the projection's, every page's unknown tags, then name lines, the deck's own
    // functions, then each page's rest, the page another page's id is on added by the deck.
    const projected = projectWritten(written, scan)
    const deck = resolveContext(projected, theme.komaLayouts, theme.komaTags)
    const pageOf = new Map<string, number>()
    for (const [index, page] of alone.entries())
      for (const id of page.ids) if (!pageOf.has(id)) pageOf.set(id, index + 1)
    expect(whole.findings).toEqual([
      ...projected.findings,
      ...alone.flatMap((page) => page.unknownTags),
      ...alone.flatMap((page) => page.nameText),
      ...deck.functionFindings,
      ...alone.flatMap((page) =>
        page.findings.map((finding) => {
          const id = page.targets.get(finding)
          const at = id === undefined ? undefined : pageOf.get(id)
          return at === undefined
            ? finding
            : { ...finding, detail: `${finding.detail} (page ${at})` }
        }),
      ),
    ])
    expect(deck.functionFindings).toHaveLength(1)
    expect(deck.said.map((finding) => finding.code)).toContain('duplicate-slot')
    expect(whole.findings).toContainEqual(
      expect.objectContaining({ code: 'unknown-target', detail: 'to=#b (page 3)' }),
    )
  }
})
