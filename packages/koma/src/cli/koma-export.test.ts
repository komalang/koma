// koma export, render and check --layout draw the deck (CLI-006, CLI-007, CLI-008).
import { describe, expect, it } from 'vitest'
import { applyChanges, formatKoma } from '../core/lang/format'
import { pngHeader } from '../core/model/resources/large-picture.test-util'
import type { ExportJob } from './browser'
import { run } from './koma'
import { CLEAN, env, exporting, sha, TIDY } from './koma.test-util'

describe('koma, the command line (ADR-0019)', () => {
  it('CLI-007: export writes the drawn file, never over lab-one that is there unless asked', async () => {
    const t = env({ 'a.koma': TIDY, 'old.pdf': 'kept' })
    const x = exporting({ bytes: new TextEncoder().encode('%PDF-1.7') })
    const e = { ...t.e, exportDeck: x.exportDeck }
    expect(await run(['export', 'a.koma', '-o', 'a.pdf'], e)).toBe(0)
    expect(t.text('a.pdf')).toBe('%PDF-1.7')
    expect(x.jobs[0]).toMatchObject({ file: 'a.koma', text: TIDY, to: 'pdf' })
    expect(await run(['export', 'a.koma', '-o', 'old.pdf'], e)).toBe(2)
    expect(t.text('old.pdf')).toBe('kept')
    expect(await run(['export', 'a.koma', '-o', 'old.pdf', '--force'], e)).toBe(0)
    expect(t.text('a.koma')).toBe(TIDY)
    expect(await run(['export', 'a.koma', '--to', 'gif', '-o', 'x.gif'], e)).toBe(2)
    expect(await run(['export', 'a.koma', '-o', 'x.gif'], e)).toBe(2)
    expect(await run(['export', 'a.koma', '--to', 'pptx', '-o', 'x.pdf'], e)).toBe(2)
    expect(await run(['export', 'a.koma', '-o', 'x.pdf', '--pages', '1'], e)).toBe(2)
  })

  it('CLI-007, EXP-001: export --steps asks the PDF for a page per build stage, alone or with a handout', async () => {
    const t = env({ 'a.koma': TIDY })
    const x = exporting({ bytes: new TextEncoder().encode('%PDF-1.7') })
    const e = { ...t.e, exportDeck: x.exportDeck }
    expect(await run(['export', 'a.koma', '-o', 'plain.pdf'], e)).toBe(0)
    expect(await run(['export', 'a.koma', '-o', 'built.pdf', '--steps'], e)).toBe(0)
    expect(
      await run(['export', 'a.koma', '--to', 'pdf', '-o', 'h.pdf', '--steps', '--handout', '4'], e),
    ).toBe(0)
    expect(x.jobs[0]).not.toHaveProperty('includeSteps')
    expect(x.jobs[1]).toMatchObject({ to: 'pdf', includeSteps: true })
    expect(x.jobs[2]).toMatchObject({ to: 'pdf', includeSteps: true, pdfLayout: 'handout-4' })
    for (const argv of [
      ['-o', 'a.html'],
      ['-o', 'a.pptx'],
      ['--to', 'png', '-o', 'pngs'],
    ])
      expect(await run(['export', 'a.koma', '--steps', ...argv], e)).toBe(2)
    expect(x.jobs).toHaveLength(3)
    expect(t.err()).toContain('--steps is only supported for PDF output')
  })

  it('reports the static animation advisory while still writing the export', async () => {
    const t = env({ 'a.koma': CLEAN })
    const x = exporting({
      bytes: new TextEncoder().encode('%PDF-1.7'),
      findings: [
        {
          level: 'warning',
          code: 'animation-static',
          detail: 'Animation is omitted from static output; the base style is used.',
        },
      ],
    })
    const code = await run(['export', 'a.koma', '-o', 'a.pdf', '--json'], {
      ...t.e,
      exportDeck: x.exportDeck,
    })
    expect(code).toBe(0)
    expect(t.text('a.pdf')).toBe('%PDF-1.7')
    expect(t.err()).toContain('warning: animation-static')
    expect(JSON.parse(t.out()).findings).toContainEqual(
      expect.objectContaining({ code: 'animation-static' }),
    )
  })

  it('CLI-007: export writes nothing when a picture cannot be read, and says which', async () => {
    const t = env({ 'a.koma': TIDY })
    const x = exporting({
      problems: [{ page: 2, code: 'missing-picture', detail: 'figs/gone.svg' }],
    })
    const e = { ...t.e, exportDeck: x.exportDeck }
    expect(await run(['export', 'a.koma', '-o', 'a.html', '--json'], e)).toBe(1)
    expect(t.disk.has('a.html')).toBe(false)
    expect(JSON.parse(t.out())).toMatchObject({
      reason: 'incomplete',
      findings: [{ page: 2, code: 'missing-picture', detail: 'figs/gone.svg' }],
    })
  })

  it('CLI-006, CLI-007, LANG-023: render and export refuse a weight that is not lab-one or rows with no height, and write nothing', async () => {
    const t = env({
      'w.koma': '+++\n\n[col weight=0: A]\n[col: B]\n',
      'r.koma': '+++\n\n[box x=0 y=0 w=50%:\n[row: A]\n[row: B]\n]\n',
    })
    let drawn = 0
    const x = {
      ...t.e,
      exportDeck: async () => {
        drawn++
        return { bytes: new Uint8Array([1]) }
      },
    }
    expect(await run(['export', 'w.koma', '-o', 'w.html'], x)).toBe(1)
    expect(await run(['export', 'r.koma', '--to', 'png', '-o', 'pages'], x)).toBe(1)
    expect(t.err()).toContain('bad-weight')
    expect(t.err()).toContain('split-unresolved')
    expect(t.disk.has('w.html')).toBe(false)
    expect(drawn).toBe(0)
  })

  it('AST-013: check --layout notes a large picture the deck shows, without failing on it', async () => {
    const raw =
      '===\ntitle: Talk\n===\n\n+++\n\n[title: Why echoes]\n[main:\n  [figure src="assets/big.png":]\n\n  [figure src="assets/small.png":]\n]\n'
    const deck = applyChanges(raw, formatKoma(raw).changes)
    const line = deck.split('\n').findIndex((l) => l.includes('big.png')) + 1
    const t = env({
      'a.koma': deck,
      'assets/big.png': pngHeader(6000, 4000),
      'assets/small.png': pngHeader(400, 300),
    })
    const x = exporting({ problems: [] })
    const e = { ...t.e, exportDeck: x.exportDeck }
    const code = await run(['check', 'a.koma', '--layout'], e)
    expect(code).toBe(0)
    expect(t.out()).toMatch(
      new RegExp(
        `^a\\.koma:${line}: note: large-picture assets/big\\.png 6000x4000, [\\d.]+ MB \\(`,
      ),
    )
    expect(t.out()).not.toContain('small.png')
    // Without --layout the pictures are not read.
    const plain = env({ 'a.koma': deck, 'assets/big.png': pngHeader(6000, 4000) })
    expect(await run(['check', 'a.koma'], plain.e)).toBe(0)
    expect(plain.out()).not.toContain('large-picture')
  })

  it('CLI-008: check --layout adds what the drawing finds, by page and koma, and fails on it', async () => {
    const t = env({ 'a.koma': CLEAN })
    const x = exporting({
      problems: [{ page: 1, code: 'overflow', detail: '#memo', line: 5 }],
    })
    const e = { ...t.e, exportDeck: x.exportDeck }
    expect(await run(['check', 'a.koma', '--layout'], e)).toBe(1)
    expect(x.jobs[0]).toMatchObject({ file: 'a.koma', text: CLEAN, to: 'layout' })
    expect(t.out()).toBe(
      'a.koma:5: warning: overflow page 1 #memo (make #memo larger with w and h, or shorten its text)\n',
    )
    const j = env({ 'a.koma': CLEAN })
    expect(
      await run(['check', 'a.koma', '--layout', '--json'], { ...j.e, exportDeck: x.exportDeck }),
    ).toBe(1)
    expect(JSON.parse(j.out())).toEqual({
      file: 'a.koma',
      digest: sha(CLEAN),
      findings: [
        {
          level: 'warning',
          code: 'overflow',
          page: 1,
          line: 5,
          detail: '#memo',
          advice: 'make #memo larger with w and h, or shorten its text',
        },
      ],
    })
    expect(t.text('a.koma')).toBe(CLEAN)
  })

  it('CLI-008: reports automatic text fitting as a warning with its scale and the room it needs', async () => {
    const t = env({ 'a.koma': CLEAN })
    const detail =
      'title fit factor 68.8%: widen by 212 px or make 64 px taller to fit at full size'
    const x = exporting({
      problems: [
        {
          page: 2,
          code: 'text-shrunk',
          detail,
          line: 5,
          widen: { px: 212 },
          taller: { px: 64 },
        },
        {
          page: 3,
          code: 'text-shrunk',
          detail:
            'box #memo fit factor 50%: widen by 300 px and make 40 px taller to fit at full size',
          line: 9,
          widen: { px: 300 },
          taller: { px: 40 },
          both: true,
        },
      ],
    })
    expect(
      await run(['check', 'a.koma', '--layout', '--json'], { ...t.e, exportDeck: x.exportDeck }),
    ).toBe(1)
    const { findings } = JSON.parse(t.out())
    expect(findings).toContainEqual({
      code: 'text-shrunk',
      level: 'warning',
      page: 2,
      line: 5,
      detail,
      widen: { px: 212 },
      taller: { px: 64 },
    })
    expect(findings).toContainEqual({
      code: 'text-shrunk',
      level: 'warning',
      page: 3,
      line: 9,
      detail: 'box #memo fit factor 50%: widen by 300 px and make 40 px taller to fit at full size',
      widen: { px: 300 },
      taller: { px: 40 },
      both: true,
    })
    const plain = env({ 'a.koma': CLEAN })
    await run(['check', 'a.koma', '--layout'], { ...plain.e, exportDeck: x.exportDeck })
    expect(plain.out()).toContain(`a.koma:5: warning: text-shrunk page 2 ${detail}\n`)
    expect(t.text('a.koma')).toBe(CLEAN)
  })

  it('CLI-008: reports generated reference collisions without changing the source', async () => {
    const t = env({ 'a.koma': CLEAN })
    const x = exporting({
      problems: [
        { page: 1, code: 'text-overlap', detail: '#summary overlaps references', line: 3 },
      ],
    })
    expect(
      await run(['check', 'a.koma', '--layout', '--json'], { ...t.e, exportDeck: x.exportDeck }),
    ).toBe(1)
    expect(JSON.parse(t.out()).findings).toContainEqual({
      code: 'text-overlap',
      level: 'warning',
      page: 1,
      line: 3,
      detail: '#summary overlaps references',
      advice: 'shorten the text, or move its box up, so it ends above references',
    })
    expect(t.text('a.koma')).toBe(CLEAN)
  })

  it('CLI-008: check --layout passes a deck drawn whole; check alone never draws', async () => {
    const t = env({ 'a.koma': CLEAN })
    const x = exporting({ problems: [] })
    const e = { ...t.e, exportDeck: x.exportDeck }
    expect(await run(['check', 'a.koma', '--layout'], e)).toBe(0)
    expect(t.out()).toBe('')
    expect(await run(['check', 'a.koma'], e)).toBe(0)
    expect(x.jobs).toHaveLength(1)
    // Without a browser, --layout cannot be honoured: a failure to run, not a pass.
    expect(await run(['check', 'a.koma', '--layout'], t.e)).toBe(2)
  })

  it('CLI-006: render writes a picture per page asked for, named by page, never over lab-one that is there', async () => {
    const png = (n: number) => new TextEncoder().encode(`png ${n}`)
    const t = env({ 'talk.koma': TIDY, 'shots/talk-03.png': 'kept' })
    const jobs: ExportJob[] = []
    const e = {
      ...t.e,
      exportDeck: async (job: ExportJob) => {
        jobs.push(job)
        const pages = job.pages ?? [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]
        return {
          pictures: pages.filter((n) => n <= 10).map((page) => ({ page, png: png(page) })),
          count: 10,
        }
      },
    }
    expect(
      await run(['export', 'talk.koma', '--to', 'png', '-o', 'out', '--pages', '1,3-4'], e),
    ).toBe(0)
    expect(jobs[0]).toMatchObject({ to: 'png', pages: [1, 3, 4] })
    expect([...t.disk.keys()].filter((k) => k.startsWith('out/'))).toEqual([
      'out/talk-01.png',
      'out/talk-03.png',
      'out/talk-04.png',
    ])
    expect(
      await run(['export', 'talk.koma', '--to', 'png', '-o', 'shots', '--pages', '3'], e),
    ).toBe(2)
    expect(t.text('shots/talk-03.png')).toBe('kept')
    expect(await run(['export', 'talk.koma', '--to', 'png', '-o', 'x', '--pages', '12'], e)).toBe(2)
    expect(await run(['export', 'talk.koma', '--to', 'png', '-o', 'x', '--pages', 'two'], e)).toBe(
      2,
    )
    expect(t.disk.has('x/talk-12.png')).toBe(false)
  })
})
