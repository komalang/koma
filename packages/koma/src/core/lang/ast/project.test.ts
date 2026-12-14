import { expect, it, vi } from 'vitest'
import { parseKoma } from '../parser'
import * as scanner from '../parser/lines'
import { KOMA_UNDERSCORES } from '../parser/markdown/markdown'
import { yamlDecoder } from '../parser/yaml-blocks'
import { projectPreamble } from '../semantics/project-head'
import { projectPage } from '../semantics/project-page'
import * as written from '../text'
import { projectWritten } from '../text'
import { direct, directText, readThrough, resolveCopy } from './read.test-util'
import { astProjectScan } from './scan'

it('LANG-002 LANG-004 LANG-013 LANG-020 projects complete settings and one-line elements without the legacy reader', () => {
  const source =
    '﻿===\r\ntitle: Sample\r\n===\r\n+++\r\n---\r\nlayout: content\r\nskip: false\r\n---\r\n[title: 😀é]\r\n[main #main .a x=5%: **Text** and $x$]\r\n'
  const expected = direct(source)
  const spy = vi.spyOn(written, 'readWritten')
  const scan = vi.spyOn(scanner, 'scanLines')
  try {
    const snapshot = readThrough(source)
    expect(spy).not.toHaveBeenCalled()
    expect(scan).toHaveBeenCalledTimes(1)
    expect(snapshot.written).toEqual(expected)
    expect(resolveCopy(snapshot)).toEqual(written.resolve(structuredClone(expected)))
  } finally {
    spy.mockRestore()
    scan.mockRestore()
  }
})

it('LANG-006 LANG-020 keeps unsupported or recovering structures on the explicit legacy fallback', () => {
  for (const source of [
    '+++\nlayout: "unfinished\n[main: Kept]\n',
    ':::\nbody { color: red; }\n+++\n\n[main: Text]\n',
  ]) {
    const snapshot = readThrough(source)
    expect(snapshot.written).toEqual(direct(source))
  }
})

it('LANG-004 LANG-013 LANG-021 keeps complete invalid YAML and authored token diagnostics identical', () => {
  const tags = [
    'body',
    'body #main .a rtl x=5% x=10%',
    'box #note title="a=b [😀]" name=authored role=authored',
    'figure src=plot.svg alt=""',
    'body x="invalid"',
    'body',
    'body',
  ]
  for (const yaml of [
    'title: Sample\nfuture: [a, b]',
    'title: A\ntitle: B',
    'title: [broken',
    'logo: none\nlogo-alt: ""',
    '{name: "😀", layout: content}',
    'title: &n Sample\nfuture: *n',
  ]) {
    for (const newline of ['\n', '\r\n']) {
      const source = (
        '\ufeff===\n' +
        yaml +
        '\n===\n' +
        tags.map((tag) => `[${tag}: **😀é** and [link](target) $x$]\n`).join('')
      ).replaceAll('\n', newline)
      const snapshot = readThrough(source)
      expect(snapshot.written).toEqual(direct(source))
      expect(resolveCopy(snapshot)).toEqual(directText(source))
    }
  }
})

it('LANG-004 LANG-005 LANG-014 projects empty bodies, colonless tags, quoted selectors and trailing whitespace exactly', () => {
  for (const line of [
    '[main]',
    '[box #note:]',
    '[main Plain text  ]',
    '[main: ] \t',
    '["Quoted tag": Text]',
    '[#only: Text]',
    '[main x=5% x=10%:]',
    '[main title="a=b [😀]": Text]',
  ]) {
    for (const newline of ['\n', '\r\n']) {
      const source = `\ufeff${line}${newline}`
      const snapshot = readThrough(source)
      expect(snapshot.written, source).toEqual(direct(source))
      expect(resolveCopy(snapshot), source).toEqual(directText(source))
    }
  }
})

it('LANG-014 LANG-015 keeps local edits and inverse edits exact with projected source ranges', async () => {
  const { isElement, walk, str } = await import('../tree')
  const source = '﻿// kept\r\n[box #one custom="😀 é" x=5%: **Text**]\r\n+++\r\n\r\n[main: Next]\r\n'
  const snapshot = readThrough(source)
  let target: import('../tree').Node | undefined
  walk(snapshot.written.tree, (node) => {
    if (!target && isElement(node)) target = node
    return undefined
  })
  if (!target) throw Error('Missing authored target')
  const change = written.setAttrs(source, target, { custom: str('Updated 😀') })
  if (!change) throw Error('Missing safe edit')
  const next = written.applyChange(source, change)
  expect(next).toBe(source.replace('custom="😀 é"', 'custom="Updated 😀"'))
  expect(readThrough(next).written).toEqual(direct(next))
  const inverse = {
    from: change.from,
    to: change.from + change.insert.length,
    insert: source.slice(change.from, change.to),
  }
  expect(written.applyChange(next, inverse)).toBe(source)
  expect(readThrough(written.applyChange(next, inverse)).written).toEqual(snapshot.written)
})

it('LANG-013 LANG-020 LANG-029 projects each page alone as the whole deck does', () => {
  const source = [
    '===',
    'title: Talk',
    'logo: mark.png',
    '===',
    '---',
    'layout: cover',
    'size: 4:3',
    '---',
    '[title: One]',
    '[box #a: A]',
    '"""',
    '0:59 + 0:04 = 1:03',
    '"""',
    '+++',
    '---',
    'class: big',
    'logo-alt: Mark',
    '---',
    'Text with a note.[^1]',
    '',
    '[^1]: The note.',
    '[line from=#a to=#b]',
    ':',
    '+++ kept',
    '[figure crop=bad src=a.png]',
    '[table widths=1,x:',
    '| a | b |',
    ']',
    '```',
  ].join('\n')
  for (const written of [source, source.replaceAll('\n', '\r\n')]) {
    const scan = astProjectScan(written, parseKoma(written))
    const whole = projectWritten(written, scan)
    // Last page first, each with a decoder of its own: nothing passes from one page to the next.
    const alone = [...scan.pages.entries()]
      .reverse()
      .map(([index, part]) =>
        projectPage(written, part, {
          first: index === 0,
          underscores: KOMA_UNDERSCORES,
          decode: yamlDecoder(written),
        }),
      )
      .reverse()
    expect(alone.map((page) => page.node)).toEqual(whole.tree.children)
    // The deck says each kind for the head and every page in turn; between the two runs of
    // kinds come what only the whole deck says (an unclosed fence, the logos).
    const head = projectPreamble(written, scan.preamble, yamlDecoder(written)).findings
    const kinds = <K extends keyof (typeof alone)[number]['findings']>(...names: K[]) =>
      names.flatMap((name) => [
        ...(name in head ? head[name as keyof typeof head] : []),
        ...alone.flatMap((page) => page.findings[name]),
      ])
    const before = kinds('reserved', 'yaml', 'typed', 'walk', 'notesTime')
    const after = kinds('labels', 'tables', 'crops', 'inline', 'colons')
    expect(before.length + after.length).toBeGreaterThan(5)
    expect(whole.findings.slice(0, before.length)).toEqual(before)
    expect(whole.findings.slice(whole.findings.length - after.length)).toEqual(after)
    expect(whole.findings.length).toBeGreaterThanOrEqual(before.length + after.length)
  }
})
