// The published way to carry Koma 0.1 text over is the command line alone (Diagnostics in
// docs/spec/language-semantics.md): `koma check` lists, `koma check --write --unsafe` fixes,
// and what has no fix is edited by hand (LANG-004, LANG-034, CLI-010).
import { expect, it } from 'vitest'
import { run } from './koma'
import { env } from './koma.test-util'

const CLEAN = '# Harbour schedule\n\n[box #ferry .card: Last boat at 23:40]\n'
const JOINED = '# Harbour schedule\n\n[box#ferry.card: Last boat at 23:40]\n'
const CAPTIONS = [
  '# Tide chart',
  '',
  '[figure #tide:',
  '  Morning tides at the harbour.',
  '',
  '  [image src="tide.png" alt="Tide chart":]',
  '',
  '  Source: harbour office.',
  ']',
  '',
  '+++',
  '',
  '[box: Evening]',
  '',
  // A caption that starts on the opening line has no fix.
  '[figure: Evening tides',
  '  [image src="evening.png" alt="Evening tide chart":]',
  '  Source: harbour office.',
  ']',
  '',
  '+++',
  '',
  '[box: Notes]',
  '',
  '[figure:',
  '  [box: A box in a figure]',
  '  Caption',
  ']',
  '',
].join('\n')

const findings = (out: string) =>
  (JSON.parse(out).findings as { code: string; line: number; advice: string }[]).map(
    ({ code, line, advice }) => ({
      code,
      line,
      fixable: advice.includes('check --write --unsafe'),
    }),
  )

it('LANG-004 LANG-034 CLI-010: the documented 0.1 migration works with koma check alone', async () => {
  const files = { 'clean.koma': CLEAN, 'joined.koma': JOINED, 'captions.koma': CAPTIONS }
  const t = env(files)

  // 1. `koma check` lists each finding with its line and writes nothing.
  expect(await run(['check', 'clean.koma'], t.e)).toBe(0)
  expect(await run(['check', 'joined.koma', '--json'], t.e)).toBe(1)
  expect(findings(t.out())).toEqual([{ code: 'joined-tag', line: 3, fixable: true }])
  const listed = env(files)
  expect(await run(['check', 'captions.koma', '--json'], listed.e)).toBe(1)
  expect(findings(listed.out())).toEqual([
    { code: 'figure-caption-split', line: 3, fixable: true },
    { code: 'figure-caption-split', line: 15, fixable: false },
    { code: 'figure-child-unsupported', line: 25, fixable: false },
  ])
  // The caption begun on the opening line says where to move it, with an example (FP-029).
  expect(listed.out()).toContain(
    '[figure: Before / [image:] / After] becomes [figure: / [image:] / Before / After]',
  )
  for (const [name, text] of Object.entries(files)) expect(t.text(name)).toBe(text)

  // 2. `koma check --write --unsafe` writes the fixes; what has none is left and listed.
  const u = env(files)
  expect(await run(['check', 'clean.koma', '--write', '--unsafe'], u.e)).toBe(0)
  expect(u.text('clean.koma')).toBe(CLEAN)
  expect(await run(['check', 'joined.koma', '--write', '--unsafe'], u.e)).toBe(0)
  expect(u.text('joined.koma')).toBe(CLEAN)
  const c = env(files)
  expect(await run(['check', 'captions.koma', '--write', '--unsafe', '--json'], c.e)).toBe(1)
  const written = c.text('captions.koma')
  expect(written).toContain(
    '[figure #tide:\n  [image src="tide.png" alt="Tide chart":]\n  Morning tides at the harbour.\n',
  )
  const left = [
    { code: 'figure-caption-split', line: 14, fixable: false },
    { code: 'figure-child-unsupported', line: 24, fixable: false },
  ]
  expect(findings(c.out())).toEqual(left)

  // 3. `koma check` lists the cases left for editing by hand until they are edited.
  const again = env({ 'captions.koma': written })
  expect(await run(['check', 'captions.koma', '--json'], again.e)).toBe(1)
  expect(findings(again.out())).toEqual(left)
  const evening =
    '[figure: Evening tides\n  [image src="evening.png" alt="Evening tide chart":]\n  Source: harbour office.\n]'
  expect(written).toContain(evening)
  const edited = written
    .replace(
      evening,
      '[figure:\n  [image src="evening.png" alt="Evening tide chart":]\n  Evening tides. Source: harbour office.\n]',
    )
    .replace('[figure:\n  [box: A box in a figure]\n  Caption\n]', '[box: A box beside a figure]')
  const done = env({ 'captions.koma': edited })
  expect(await run(['check', 'captions.koma'], done.e)).toBe(0)
})
