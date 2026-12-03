// koma format and check put a deck in the standard form only when asked (CLI-004, CLI-010).
import { describe, expect, it } from 'vitest'
import { directText, readThrough, resolveCopy } from '../core/lang/ast/read.test-util'
import { applyChanges, formatKoma } from '../core/lang/format'
import { meaning } from '../core/lang/semantics/meaning'
import { readText, writeText } from '../io/public/text-format'
import type { ExportJob } from './browser'
import { detectMarkdownDialect } from './commands/import-document'
import { run } from './koma'
import { CLEAN, env, MESSY, sha, TIDY } from './koma.test-util'

it.each(['\n', '\r\n', '\r'])(
  'LANG-019, LANG-003: CLI and the shared formatter retain meaning and input diagnostic positions with %j endings',
  async (ending) => {
    const raw =
      '\ufeff' +
      [
        '[title   : 😀é __Important__]',
        '; keep unknown source  ',
        '[main: 日本語]',
        '+++',
        '',
        ':::',
        '.broken { color: red;',
        '[box   : do not reinterpret]',
        '',
      ].join(ending)
    // Both hosts format normalized editor text; offsets are UTF-16 in that input,
    // not byte offsets or positions in the BOM/CRLF disk representation.
    const { text, format } = readText(raw)
    const before = readThrough(text)
    const snapshot = JSON.stringify(before)
    const formatted = formatKoma(text)
    const output = applyChanges(text, formatted.changes)
    expect(output).not.toBe(text)
    expect(meaning(output)).toBe(meaning(text))
    expect(formatKoma(output).changes).toEqual([])
    expect(resolveCopy(before)).toEqual(directText(text))
    expect(resolveCopy(readThrough(output))).toEqual(directText(output))
    expect(JSON.stringify(before)).toBe(snapshot)

    const blocked = text.indexOf(':::')
    expect(formatted.skipped).toContainEqual({
      level: 'error',
      code: 'misplaced-scoped-block',
      range: { from: blocked, to: text.length },
    })
    expect(output.slice(output.indexOf(':::'))).toBe(text.slice(blocked))
    // --write writes the standard form; the error it leaves as written still ends with 1.
    const written = env({ 'fixture.koma': raw })
    expect(await run(['format', 'fixture.koma', '--write'], written.e)).toBe(1)
    expect(written.text('fixture.koma')).toBe(writeText(output, format))
    const preview = env({ 'fixture.koma': raw })
    expect(await run(['format', 'fixture.koma'], preview.e)).toBe(1)
    expect(preview.out()).toBe(
      'fixture.koma: not in the standard form; koma format --write puts it there\n',
    )
    expect(preview.text('fixture.koma')).toBe(raw)

    const check = env({ 'fixture.koma': raw })
    expect(await run(['format', 'fixture.koma', '--json'], check.e)).toBe(1)
    expect(JSON.parse(check.out())).toEqual({
      file: 'fixture.koma',
      digest: sha(raw),
      changed: true,
      // Each with how to fix it (CLI-001).
      findings: formatted.skipped.map((f) => ({
        ...f,
        advice: 'write the deck’s CSS under css: in the === settings',
      })),
    })
    expect(check.text('fixture.koma')).toBe(raw)
    const repeated = env({ 'fixture.koma': writeText(output, format) })
    // Unsafe source remains an error even after every safe edit has been applied.
    expect(await run(['format', 'fixture.koma', '--json'], repeated.e)).toBe(1)
    expect(JSON.parse(repeated.out())).toMatchObject({
      changed: false,
      findings: [
        {
          code: 'misplaced-scoped-block',
          range: { from: output.indexOf(':::'), to: output.length },
        },
      ],
    })
    expect(output.indexOf(':::')).not.toBe(blocked)
  },
)

describe('koma, the command line (ADR-0019)', () => {
  it('CLI-004: format says the file is not in the standard form and leaves it; --write puts it there', async () => {
    const t = env({ 'a.koma': MESSY })
    expect(await run(['format', 'a.koma'], t.e)).toBe(1)
    expect(t.out()).toBe('a.koma: not in the standard form; koma format --write puts it there\n')
    expect(t.text('a.koma')).toBe(MESSY)
    expect(t.err()).toContain('a.koma:10')

    const w = env({ 'a.koma': MESSY })
    expect(await run(['format', 'a.koma', '--write'], w.e)).toBe(0)
    expect(w.text('a.koma')).toBe(TIDY)
    expect(w.out()).toBe('a.koma: formatted\n')
    // Twice changes nothing more, and a file in the standard form says nothing.
    const again = env({ 'a.koma': TIDY })
    expect(await run(['format', 'a.koma'], again.e)).toBe(0)
    expect(again.out()).toBe('')
    expect(await run(['format', 'a.koma', '--write'], again.e)).toBe(0)
    expect(again.text('a.koma')).toBe(TIDY)
    // The old names are gone, with no alias.
    expect(await run(['fmt', 'a.koma'], again.e)).toBe(2)
    expect(await run(['format', 'a.koma', '--check'], again.e)).toBe(2)
  })

  it('CLI-004: an insertion and a rewritten tag at one offset are applied in order, as the app does', async () => {
    // A page break with no blank line before a tag the formatter rewrites: the blank line and
    // the tag share an offset. Applied out of order this wrote `[title: Why echoes]]`.
    const source = '===\ntitle: Talk\n===\n+++\n[title  : Why echoes]\n'
    const t = env({ 'a.koma': source })
    expect(await run(['format', 'a.koma', '--write'], t.e)).toBe(0)
    expect(t.text('a.koma')).toBe(applyChanges(source, formatKoma(source).changes))
    expect(t.text('a.koma')).toContain('[title: Why echoes]\n')
    expect(t.text('a.koma')).not.toContain(']]')
    const c = env({ 'a.koma': source })
    expect(await run(['check', 'a.koma', '--write'], c.e)).toBe(0)
    expect(c.text('a.koma')).toBe(t.text('a.koma'))
  })

  it('CLI-010 FMT-009 LANG-019: not-formatted names where and why, attribute order among the causes', async () => {
    // Attribute order is part of the standard form: a tag out of order is not formatted.
    const reordered = '[image src="figs/a.svg" x=10% w=40%:]\n'
    const t = env({ 'a.koma': reordered })
    expect(await run(['check', 'a.koma', '--json'], t.e)).toBe(1)
    expect(JSON.parse(t.out()).findings).toEqual([
      expect.objectContaining({
        code: 'not-formatted',
        detail:
          'not in the standard form, from line 1: attribute order (FMT-009); koma check --write puts it there',
      }),
    ])
    const mixed = '[title: Fictional]\n[main:\nText.\n]\n[image src="figs/a.svg" x=10%:]\n'
    const m = env({ 'a.koma': mixed })
    expect(await run(['check', 'a.koma'], m.e)).toBe(1)
    expect(m.out()).toContain(
      'not in the standard form, from line 3: spacing, indentation or line breaks, attribute order (FMT-009); koma check --write puts it there',
    )
  })

  it('CLI-010: check lints and formats; it writes only with --write, then the safe fixes and the form', async () => {
    // A line's h has no effect, so removing it is safe; a tag without its colon is held, so
    // writing the colon changes what is drawn, and is left without --unsafe.
    const source =
      '===\ntitle: Talk\n===\n\n+++\n\n[title Why echoes]\n[main:\nBody **text**.\n]\n[line x1=0 y1=0 x2=100px y2=0 h=40px:]\n'
    const t = env({ 'a.koma': source })
    expect(await run(['check', 'a.koma', '--json'], t.e)).toBe(1)
    const said = JSON.parse(t.out())
    expect(said.digest).toBe(sha(source))
    expect(said.findings.map((f: { code: string }) => f.code)).toEqual(
      expect.arrayContaining(['missing-colon', 'line-no-height', 'not-formatted']),
    )
    expect(t.text('a.koma')).toBe(source)

    const w = env({ 'a.koma': source })
    expect(await run(['check', 'a.koma', '--write', '--json'], w.e)).toBe(1)
    const safe =
      '===\ntitle: Talk\n===\n\n+++\n\n[title Why echoes]\n[main:\n  Body **text**.\n]\n[line x1=0 y1=0 x2=100px y2=0:]\n'
    expect(w.text('a.koma')).toBe(safe)
    const written = JSON.parse(w.out())
    expect(written).toEqual({
      file: 'a.koma',
      previous: sha(source),
      changed: true,
      unsafeLeft: 1,
      digest: sha(safe),
      findings: [expect.objectContaining({ code: 'missing-colon' })],
    })
    expect(written.findings[0].advice).toMatch(/check --write --unsafe adds the “:”$/)
    expect(w.err()).toContain(
      'a.koma: left 1 fix that may change the meaning; koma check --write --unsafe makes them, or choose each in the app',
    )

    const u = env({ 'a.koma': source })
    expect(await run(['check', 'a.koma', '--write', '--unsafe', '--json'], u.e)).toBe(0)
    const fixed =
      '===\ntitle: Talk\n===\n\n+++\n\n[title: Why echoes]\n[main:\n  Body **text**.\n]\n[line x1=0 y1=0 x2=100px y2=0:]\n'
    expect(u.text('a.koma')).toBe(fixed)
    expect(JSON.parse(u.out())).toEqual({
      file: 'a.koma',
      previous: sha(source),
      changed: true,
      digest: sha(fixed),
      findings: [],
    })
    expect(u.err()).toBe('')
    // --unsafe is only for --write: a usage error, and nothing is read or written.
    const alone = env({ 'a.koma': source })
    expect(await run(['check', 'a.koma', '--unsafe'], alone.e)).toBe(2)
    expect(alone.err()).toContain('--unsafe is for --write')
    expect(alone.text('a.koma')).toBe(source)
    expect(await run(['lint', 'a.koma', '--unsafe'], alone.e)).toBe(2)
    expect(await run(['format', 'a.koma', '--write', '--unsafe'], alone.e)).toBe(2)
    // Nothing left: check says nothing and writes nothing.
    const again = env({ 'a.koma': fixed })
    expect(await run(['check', 'a.koma'], again.e)).toBe(0)
    expect(again.out()).toBe('')
    expect(await run(['check', 'a.koma', '--write'], again.e)).toBe(0)
    expect(again.text('a.koma')).toBe(fixed)
    // What --write cannot fix is still reported, and ends with 1.
    const open = env({ 'b.koma': '+++\n\n[box x=1%:\nopen\n' })
    expect(await run(['check', 'b.koma', '--write'], open.e)).toBe(1)
    expect(open.out()).toContain('b.koma:3')
  })

  it('CLI-003: lint reports what the linter finds and never writes, formatted or not', async () => {
    const t = env({ 'a.koma': MESSY, 'b.koma': '+++\n\n[box x=1%:\nopen\n' })
    expect(await run(['lint', 'a.koma', '--json'], t.e)).toBe(0)
    expect(JSON.parse(t.out()).findings.every((f: { level: string }) => f.level === 'note')).toBe(
      true,
    )
    expect(t.text('a.koma')).toBe(MESSY)
    expect(await run(['lint', 'b.koma'], t.e)).toBe(1)
    expect(await run(['lint', 'b.koma', '--write'], t.e)).toBe(2)
  })

  it('CLI-011 KAST-004: parse prints the Koma AST, as JSON of its version with --json, and writes nothing', async () => {
    const t = env({ 'a.koma': CLEAN })
    expect(await run(['parse', 'a.koma', '--json'], t.e)).toBe(0)
    const out = JSON.parse(t.out())
    expect(Object.keys(out)).toEqual(['file', 'digest', 'astVersion', 'tree'])
    expect(out).toMatchObject({ file: 'a.koma', digest: sha(CLEAN), astVersion: 1 })
    expect(out.tree.type).toBe('root')
    expect(out.tree.position.start).toEqual({ line: 1, column: 1, offset: 0 })
    const shown = env({ 'a.koma': CLEAN })
    expect(await run(['parse', 'a.koma'], shown.e)).toBe(0)
    expect(shown.out()).toMatch(/^root\[\d+\]/)
    expect(shown.out()).toContain('element')
    expect(shown.out()).not.toContain('\u001b[')
    expect(shown.text('a.koma')).toBe(CLEAN)
  })

  it('CLI-004: format keeps CRLF line endings and a byte order mark, as the app saves them', async () => {
    const crlf = `﻿${MESSY.replaceAll('\n', '\r\n')}`
    const t = env({ 'w.koma': crlf })
    expect(await run(['format', 'w.koma', '--write'], t.e)).toBe(0)
    expect(t.text('w.koma')).toBe(`﻿${TIDY.replaceAll('\n', '\r\n')}`)
  })

  it('LANG-003 CLI-004: format keeps // comments and rejects removed --legacy-comments / --legacy-emphasis flags', async () => {
    const source = '\uFEFF// kept\r\n[main:\r\n  __underline__\r\n]\r\n'
    const t = env({ 'keep.koma': source })
    expect(await run(['format', 'keep.koma', '--write'], t.e)).toBe(0)
    expect(t.text('keep.koma')).toBe(source)
    expect(await run(['format', 'keep.koma', '--legacy-comments'], t.e)).toBe(2)
    expect(await run(['format', 'keep.koma', '--legacy-emphasis'], t.e)).toBe(2)
  })

  it('LANG-011 CLI-004: koma import reads the dialect given, or the one the file shows, and never replaces input or output', async () => {
    const raw = '\uFEFF__Word__ and [note]{.underline}\r\n'
    const preview = env({ 'source.md': raw })
    expect(await run(['import', 'source.md', '--from', 'commonmark'], preview.e)).toBe(0)
    expect(preview.out()).toBe('\uFEFF**Word** and [note]\\{.underline}\r\n')
    expect(preview.text('source.md')).toBe(raw)
    // Left out, --from is read from the file: a Pandoc span here.
    const detected = env({ 'source.md': raw })
    expect(await run(['import', 'source.md', '--json'], detected.e)).toBe(0)
    expect(JSON.parse(detected.out())).toEqual({
      file: 'source.md',
      from: 'pandoc',
      source: '\uFEFF**Word** and __note__\r\n',
    })
    expect(await run(['import', 'source.md', '--from', 'textile'], detected.e)).toBe(2)
    expect(await run(['import', 'source.koma'], detected.e)).toBe(2)

    const copied = env({ 'source.md': raw })
    const command = ['import', 'source.md', '--from', 'pandoc', '-o', 'result.koma']
    expect(await run(command, copied.e)).toBe(0)
    expect(copied.text('result.koma')).toBe('\uFEFF**Word** and __note__\r\n')
    expect(copied.text('source.md')).toBe(raw)
    expect(await run(command, copied.e)).toBe(2)
    expect(copied.text('result.koma')).toBe('\uFEFF**Word** and __note__\r\n')
    expect(await run(['import', 'source.md', '-o', 'source.md'], copied.e)).toBe(2)
    const unsupported = env({ 'source.md': '_**bold** italic_' })
    expect(await run(command, unsupported.e)).toBe(1)
    expect(unsupported.disk.has('result.koma')).toBe(false)
    expect(unsupported.text('source.md')).toBe('_**bold** italic_')
  })

  it('CLI-004, LANG-003: format and check read a file that ends its lines with a lone CR, and keep CR', async () => {
    const cr = MESSY.replaceAll('\n', '\r')
    const t = env({ 'w.koma': cr })
    expect(await run(['format', 'w.koma', '--write'], t.e)).toBe(0)
    expect(t.text('w.koma')).toBe(TIDY.replaceAll('\n', '\r'))
    const lf = env({ 'l.koma': TIDY })
    expect(await run(['check', 'w.koma', '--json'], t.e)).toBe(
      await run(['check', 'l.koma', '--json'], lf.e),
    )
    expect(JSON.parse(t.out().split('\n').at(-2) ?? '{}').findings).toEqual(
      JSON.parse(lf.out().split('\n').at(-2) ?? '{}').findings,
    )
  })

  it('CLI-004: format --write leaves an external change made after reading intact', async () => {
    const t = env({ 'a.koma': MESSY })
    const external = '[title: External change]\n'
    const read = t.e.read
    let reads = 0
    t.e.read = (path) => {
      const bytes = read(path)
      if (++reads === 1) t.disk.set(path, new TextEncoder().encode(external))
      return bytes
    }
    expect(await run(['format', 'a.koma', '--write', '--json'], t.e)).toBe(1)
    expect(t.text('a.koma')).toBe(external)
    expect(JSON.parse(t.out())).toMatchObject({
      reason: 'digest-mismatch',
      digest: sha(external),
    })
  })

  it('CLI-004: format --write does not recreate a source removed after reading', async () => {
    const t = env({ 'a.koma': MESSY })
    const read = t.e.read
    let reads = 0
    t.e.read = (path) => {
      const bytes = read(path)
      if (++reads === 1) t.disk.delete(path)
      return bytes
    }
    expect(await run(['format', 'a.koma', '--write', '--json'], t.e)).toBe(2)
    expect(t.disk.has('a.koma')).toBe(false)
    expect(JSON.parse(t.out())).toMatchObject({ reason: 'io' })
  })
})

it('LANG-006, CLI-003: unknown tags fail checks but exports report omissions and preserve source', async () => {
  const source = '[title: Public]\n[theorem: Example]\n'
  for (const args of [
    ['check', 'a.koma', '--json'],
    ['export', 'a.koma', '-o', 'out.html'],
  ]) {
    const f = env({ 'a.koma': source })
    f.e.exportDeck = async () => ({ bytes: new Uint8Array([1]) })
    expect(await run(args, f.e)).toBe(args[0] === 'check' ? 1 : 0)
    expect(f.out() + f.err()).toContain('unknown-tag')
    expect(f.disk.size).toBe(args[0] === 'check' ? 1 : 2)
    expect(f.text('a.koma')).toBe(source)
  }
  const f = env({ 'a.koma': `===\ntheme: ./theme/theme.koma\n===\n${source}` })
  expect(await run(['check', 'a.koma', '--json'], f.e)).toBe(1)
  expect(f.out()).toContain('theme-tag-unchecked')
  expect(f.out()).not.toContain('"unknown-tag"')
})

it('LANG-011, CLI-010: ## is a note; only check --write --unsafe writes it as #, and format keeps the marks', async () => {
  const deck = '[title: 計画]\n[main:\n  ## 見出し\n  本文。\n]\n'
  const lint = env({ 'plan.koma': deck })
  // A note alone does not fail.
  expect(await run(['check', 'plan.koma'], lint.e)).toBe(0)
  expect(lint.out()).toContain('deep-heading')
  expect(lint.text('plan.koma')).toBe(deck)
  const formatted = env({ 'plan.koma': deck })
  expect(await run(['format', 'plan.koma', '--write'], formatted.e)).toBe(0)
  expect(formatted.text('plan.koma')).toBe(deck)
  // `##` is h4 and `#` is h3: the fix changes the structure, so --write alone leaves it and says so.
  const kept = env({ 'plan.koma': deck })
  expect(await run(['check', 'plan.koma', '--write'], kept.e)).toBe(0)
  expect(kept.text('plan.koma')).toBe(deck)
  expect(kept.out()).toContain('deep-heading')
  expect(kept.out()).toContain('check --write --unsafe does it')
  expect(kept.err()).toContain('koma check --write --unsafe makes them, or choose each in the app')
  const fixed = env({ 'plan.koma': deck })
  expect(await run(['check', 'plan.koma', '--write', '--unsafe'], fixed.e)).toBe(0)
  expect(fixed.text('plan.koma')).toBe(deck.replace('## 見出し', '# 見出し'))
  expect(fixed.err()).toBe('')
})

it('LANG-047 CLI-010: an unavailable drawing does not stop the plain source check', async () => {
  const source =
    '===\ncss: |\n  box.reveal { transition: opacity 450ms; }\n===\n\n' +
    '[box .reveal x=10% y=20% step=1: Text]\n'
  const written = applyChanges(source, formatKoma(source).changes)
  const fixture = env({ 'input.koma': written })
  const attempted: ExportJob[] = []
  fixture.e.exportDeck = async (job) => {
    attempted.push(job)
    throw Error('dist/export.html is unavailable')
  }
  expect(await run(['check', 'input.koma', '--json'], fixture.e)).toBe(0)
  expect(attempted.map(({ to }) => to)).toEqual(['motion-findings'])
  expect(JSON.parse(fixture.out()).findings).toEqual([])
  expect(fixture.err()).toContain('CSS motion could not be inspected')
  expect(fixture.text('input.koma')).toBe(written)
})

describe('CLI-004: the Markdown flavour koma import reads when --from is left out', () => {
  it.each([
    ['plain *text* and `code`\n', 'commonmark'],
    ['| a | b |\n| --- | --- |\n| 1 | 2 |\n', 'gfm'],
    ['~~gone~~ here\n', 'gfm'],
    ['- [ ] todo\n- [x] done\n', 'gfm'],
    ['a [span]{.underline} here\n', 'pandoc'],
  ])('%j is %s', (source, dialect) => {
    expect(detectMarkdownDialect(source)).toBe(dialect)
  })
})

it('THM-023, CLI-004: koma format --write writes a grid on page for the page body; koma check says it before', async () => {
  const raw =
    '===\ntitle: T\ncss: |\n  @layout content {\n    page { display: grid; grid-template-rows: 40px minmax(0,1fr) calc(100% - 900px); }\n    main { grid-row: 2; }\n  }\n===\n\n[main: Text]\n'
  const before = env({ 'deck.koma': raw })
  await run(['check', 'deck.koma', '--json'], before.e)
  expect(before.out()).toContain('legacy-page-grid')
  const written = env({ 'deck.koma': raw })
  expect(await run(['format', 'deck.koma', '--write'], written.e)).toBe(0)
  expect(written.text('deck.koma')).toContain(
    [
      '    page { padding-top: 40px; }',
      '    page-body { grid-template-rows: minmax(0,1fr); }',
      '    page-footer { min-height: calc(var(--page-height,1080px) - 900px - var(--page-padding-bottom)); }',
      '    main { grid-row: 1; }',
    ].join('\n'),
  )
  const after = env({ 'deck.koma': written.text('deck.koma') })
  await run(['check', 'deck.koma', '--json'], after.e)
  expect(after.out()).not.toContain('legacy-page-grid')
})
