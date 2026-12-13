import { describe, expect, it } from 'vitest'
import { SHIPPED_THEMES } from '../core/model/themes/theme'
import type { ExportResult } from './browser'
import { type Env, run } from './koma'

/**
 * How each command ends when something goes wrong (CLI-001): 0 done, 1 a condition not met,
 * 2 a usage error, a read or write that failed, or a failure inside. With --json the one
 * object on standard output names the reason; the message on standard error names the file.
 */

type Fixture = {
  files?: Record<string, string>
  host?: Partial<Env>
  /** Writes to paths starting with this fail as a missing folder does. */
  unwritable?: string
}

const missing = (path: string, verb = 'open') =>
  Object.assign(new Error(`ENOENT: no such file or directory, ${verb} '${path}'`), {
    code: 'ENOENT',
  })

async function koma(argv: string[], { files = {}, host = {}, unwritable }: Fixture = {}) {
  const disk = new Map<string, Uint8Array>(
    Object.entries(files).map(([k, v]) => [k, new TextEncoder().encode(v)]),
  )
  const before = new Map(disk)
  let out = ''
  let err = ''
  const env: Env = {
    read: (path) => {
      const bytes = disk.get(path)
      if (!bytes) throw missing(path)
      return bytes
    },
    exists: (path) => disk.has(path),
    write: (path, bytes, options) => {
      if (unwritable && path.startsWith(unwritable)) throw missing(path)
      if (options?.flag === 'wx' && disk.has(path))
        throw Object.assign(new Error(`EEXIST: file already exists, open '${path}'`), {
          code: 'EEXIST',
        })
      disk.set(path, bytes)
    },
    stdout: (text) => {
      out += text
    },
    stderr: (text) => {
      err += text
    },
    makeFolder: () => {},
    ...host,
  }
  const code = await run([...argv, '--json'], env)
  const body = out ? (JSON.parse(out) as { reason?: string; findings?: unknown[] }) : {}
  const unchanged = [...before].every(([path, bytes]) => disk.get(path) === bytes)
  return { code, reason: body.reason, body, err, disk, unchanged }
}

const DECK = '[title: A]\n'
const UNFORMATTED = '[title:A]\n'
const BAD_DECK_YAML = '===\ntheme: default\ntitle: [unclosed\n===\n\n[title: A]\n'
const BAD_PAGE_YAML = '[title: A]\n\n+++\n\n---\nlayout: [x\n---\n\n[title: B]\n'
const NOT_CARRIED = '===\ntheme: nosuch\n===\n\n[title: A]\n'

const drawn = (result: ExportResult): Partial<Env> => ({ exportDeck: async () => result })
const drawsBytes = drawn({ bytes: new Uint8Array([1]) })
const missingPicture = drawn({
  problems: [{ page: 1, code: 'missing-picture', detail: 'figs/gone.png', line: 1 }],
} as unknown as ExportResult)
const packs: Partial<Env> = { packageDeck: async () => new Uint8Array([1]) }

describe('CLI-001: 0 when the command is done', () => {
  it('lint, format, check and parse a clean deck; new, convert and pack write their file', async () => {
    for (const command of ['lint', 'format', 'check', 'parse'])
      expect((await koma([command, 'a.koma'], { files: { 'a.koma': DECK } })).code, command).toBe(0)
    const created = await koma(['new', 'b.koma'])
    expect(created.code).toBe(0)
    expect(created.disk.has('b.koma')).toBe(true)
    const converted = await koma(['export', 'a.koma', '-o', 'a.pdf'], {
      files: { 'a.koma': DECK },
      host: drawsBytes,
    })
    expect(converted.code).toBe(0)
    expect(converted.disk.has('a.pdf')).toBe(true)
    const packed = await koma(['pack', 'a.koma', '-o', 'a.komadoc'], {
      files: { 'a.koma': DECK },
      host: packs,
    })
    expect(packed.code).toBe(0)
    expect(packed.disk.has('a.komadoc')).toBe(true)
  })

  it('--force writes over an existing output', async () => {
    const result = await koma(['export', 'a.koma', '-o', 'a.pdf', '--force'], {
      files: { 'a.koma': DECK, 'a.pdf': 'old' },
      host: drawsBytes,
    })
    expect(result.code).toBe(0)
    expect(result.disk.get('a.pdf')).toEqual(new Uint8Array([1]))
  })
})

describe('CLI-001: 1 when an expected condition does not hold', () => {
  it.each([
    ['deck settings', BAD_DECK_YAML, 'bad-yaml'],
    // The page's --- closes its settings even after the open [ (LANG-020).
    ['page settings', BAD_PAGE_YAML, 'bad-yaml'],
  ])('LANG-002: broken YAML in the %s is a finding, for lint and check', async (_, text, code) => {
    for (const command of ['lint', 'check']) {
      const result = await koma([command, 'a.koma'], { files: { 'a.koma': text } })
      expect(result.code, command).toBe(1)
      expect(JSON.stringify(result.body.findings), command).toContain(code)
      expect(JSON.stringify(result.body.findings), command).not.toContain('unclosed-settings')
      expect(result.unchanged, command).toBe(true)
    }
  })

  it('LANG-020: an open value in page settings is said on its line, and the page reads', async () => {
    const result = await koma(['lint', 'a.koma'], { files: { 'a.koma': BAD_PAGE_YAML } })
    const findings = result.body.findings as { code: string; line?: number }[]
    expect(findings.map((finding) => [finding.code, finding.line])).toEqual([['bad-yaml', 6]])
  })

  it.each([
    ['deck settings', BAD_DECK_YAML, 'bad-yaml'],
    ['page settings', BAD_PAGE_YAML, 'bad-yaml'],
  ])(
    'CLI-007: convert writes nothing for broken YAML in the %s, and names the line',
    async (_, text, code) => {
      const result = await koma(['export', 'a.koma', '-o', 'a.pdf'], {
        files: { 'a.koma': text },
        host: drawsBytes,
      })
      expect(result.code).toBe(1)
      expect(result.reason).toBe('incomplete')
      expect(result.err).toMatch(new RegExp(`a\\.koma:\\d+: error: ${code}`))
      expect(result.disk.has('a.pdf')).toBe(false)
    },
  )

  it('CLI-004, CLI-010: a deck not in the standard form', async () => {
    expect((await koma(['format', 'a.koma'], { files: { 'a.koma': UNFORMATTED } })).code).toBe(1)
    const checked = await koma(['check', 'a.koma'], { files: { 'a.koma': UNFORMATTED } })
    expect(checked.code).toBe(1)
    expect(JSON.stringify(checked.body.findings)).toContain('not-formatted')
  })

  it('CLI-007, CLI-008: a picture that cannot be read is named by page, and nothing is written', async () => {
    const converted = await koma(['export', 'a.koma', '-o', 'a.pdf'], {
      files: { 'a.koma': DECK },
      host: missingPicture,
    })
    expect([converted.code, converted.reason]).toEqual([1, 'incomplete'])
    expect(converted.err).toContain('a.koma page 1: missing-picture figs/gone.png')
    expect(converted.disk.has('a.pdf')).toBe(false)
    const checked = await koma(['check', 'a.koma', '--layout'], {
      files: { 'a.koma': DECK },
      host: missingPicture,
    })
    expect(checked.code).toBe(1)
    expect(JSON.stringify(checked.body)).toContain('figs/gone.png')
  })
})

describe('CLI-001: 2 for a usage error', () => {
  it.each([
    ['an unknown option', ['lint', 'a.koma', '--bogus'], '--bogus'],
    ['no file', ['lint'], 'one file'],
    ['an unknown command', ['render', 'a.koma'], 'no command named render'],
    ['export without -o', ['export', 'a.koma'], '-o'],
    [
      'an -o extension export cannot write',
      ['export', 'a.koma', '-o', 'a.docx'],
      '.html, .pdf or .pptx',
    ],
    [
      '--to that does not match -o',
      ['export', 'a.koma', '--to', 'pdf', '-o', 'a.html'],
      'does not match a.html',
    ],
    ['--pages without --to png', ['export', 'a.koma', '--pages', '1', '-o', 'a.pdf'], '--to png'],
    ...(['a.html', 'a.pptx'] as const).flatMap((out) =>
      (
        [
          ['--steps', []],
          ['--include-skipped', []],
          ['--handout', ['2']],
        ] as const
      ).map(([flag, value]): [string, string[], string] => [
        `${flag} with ${out}`,
        ['export', 'a.koma', flag, ...value, '-o', out],
        `${flag} is only supported for PDF output`,
      ]),
    ),
    [
      '--steps with --to png',
      ['export', 'a.koma', '--to', 'png', '--steps', '-o', 'pngs'],
      '--steps is only supported for PDF output',
    ],
    [
      '--include-skipped with --to png',
      ['export', 'a.koma', '--to', 'png', '--include-skipped', '-o', 'pngs'],
      '--include-skipped is only supported for PDF output',
    ],
    ['--browser without --layout', ['check', 'a.koma', '--browser', '/b'], '--layout'],
    ['a page size new does not know', ['new', 'b.koma', '--size', 'huge'], 'huge'],
    ['a pack output that is not .komadoc', ['pack', 'a.koma', '-o', 'a.zip'], '.komadoc'],
  ])('%s', async (_, argv, message) => {
    const result = await koma(argv, {
      files: { 'a.koma': DECK },
      host: { ...drawsBytes, ...packs },
    })
    expect([result.code, result.reason]).toEqual([2, 'usage'])
    expect(result.err).toContain(message)
    expect(result.err).toContain('Usage: koma')
    expect(result.unchanged).toBe(true)
  })

  it('CLI-013: theme copy of a name koma does not carry names the ones it does', async () => {
    const result = await koma(['theme', 'copy', 'nosuch', '-o', 'themes/x'], {
      host: { copyTheme: async () => Promise.reject(Error('must not copy')) },
    })
    expect([result.code, result.reason]).toEqual([2, 'usage'])
    for (const name of SHIPPED_THEMES) expect(result.err).toContain(name)
  })

  it('CLI-007: an output that is the input is not written', async () => {
    const result = await koma(['export', 'a.koma', '-o', 'b.pdf'], {
      files: { 'a.koma': DECK },
      host: { ...drawsBytes, sameFile: () => true },
    })
    expect(result.code).toBe(2)
    expect(result.err).toContain('must not replace the input')
    expect(result.unchanged).toBe(true)
  })
})

describe('CLI-001: 2 when a file cannot be read or written', () => {
  it.each([
    ['lint'],
    ['format'],
    ['check'],
    ['parse'],
    ['export', '-o', 'a.pdf'],
    ['pack', '-o', 'a.komadoc'],
  ])('%s of a file that is not there names it', async (command, ...rest) => {
    const result = await koma([command, 'gone.koma', ...rest], {
      host: { ...drawsBytes, ...packs },
    })
    expect([result.code, result.reason]).toEqual([2, 'io'])
    expect(result.err).toContain('koma: cannot read gone.koma')
  })

  it('a file that is not UTF-8 text', async () => {
    const result = await koma(['lint', 'a.koma'], {
      host: { read: () => new Uint8Array([0xff, 0xfe, 0xfd, 0x80]) },
    })
    expect([result.code, result.reason]).toEqual([2, 'io'])
    expect(result.err).toContain('a.koma is not a valid UTF-8 Koma text source')
  })

  it.each([
    ['export', ['export', 'a.koma', '-o', 'nodir/a.pdf'], 'nodir/a.pdf'],
    ['pack', ['pack', 'a.koma', '-o', 'nodir/a.komadoc'], 'nodir/a.komadoc'],
    ['new', ['new', 'nodir/b.koma'], 'nodir/b.koma'],
  ])('%s to a folder that is not there names the output', async (_, argv, out) => {
    const result = await koma(argv, {
      files: { 'a.koma': DECK },
      host: { ...drawsBytes, ...packs },
      unwritable: 'nodir/',
    })
    expect([result.code, result.reason]).toEqual([2, 'io'])
    expect(result.err).toContain(`koma: cannot write ${out}`)
    expect(result.unchanged).toBe(true)
  })

  it('format --write that cannot write keeps the source', async () => {
    const result = await koma(['format', 'a.koma', '--write'], {
      files: { 'a.koma': UNFORMATTED },
      unwritable: 'a.koma',
    })
    expect([result.code, result.reason]).toEqual([2, 'io'])
    expect(result.err).toContain('koma: cannot write a.koma')
    expect(result.unchanged).toBe(true)
  })

  it.each([
    ['theme copy', ['theme', 'copy', 'gone/theme.koma', '-o', 'themes/x'], 'copyTheme'],
    ['theme freeze', ['theme', 'freeze', 'gone.koma'], 'freezeTheme'],
  ])(
    '%s whose file is not there is a read failure, not an unmet condition',
    async (command, argv, host) => {
      const result = await koma(argv, {
        host: { [host]: async () => Promise.reject(missing('gone', 'lstat')) },
      })
      expect([result.code, result.reason]).toEqual([2, 'io'])
      expect(result.err).toContain(`koma ${command}: ENOENT`)
    },
  )

  it('theme copy and theme freeze that do not complete for another reason are 1', async () => {
    const copy = await koma(['theme', 'copy', 'default', '-o', 'themes/x'], {
      host: { copyTheme: async () => Promise.reject(Error('Theme copy exceeds the size limit')) },
    })
    expect([copy.code, copy.reason]).toEqual([1, 'incomplete'])
    const freeze = await koma(['theme', 'freeze', 'a.koma'], {
      files: { 'a.koma': DECK },
      host: { freezeTheme: async () => Promise.reject(Error('requires a local theme.koma')) },
    })
    expect([freeze.code, freeze.reason]).toEqual([1, 'incomplete'])
  })
})

describe('CLI-001: 2 when the output is there already', () => {
  it.each([
    ['export', ['export', 'a.koma', '-o', 'a.pdf'], 'a.pdf', '--force'],
    ['pack', ['pack', 'a.koma', '-o', 'a.komadoc'], 'a.komadoc', ''],
    ['new', ['new', 'a.koma'], 'a.koma', ''],
  ])('%s does not write over %s', async (_, argv, out, hint) => {
    const result = await koma(argv, {
      files: { 'a.koma': DECK, 'a.pdf': 'old', 'a.komadoc': 'old' },
      host: { ...drawsBytes, ...packs },
    })
    expect([result.code, result.reason]).toEqual([2, 'exists'])
    expect(result.err).toContain(`${out} is there already`)
    if (hint) expect(result.err).toContain(hint)
    expect(result.unchanged).toBe(true)
  })
})

describe('CLI-012, CLI-013: 2 when koma cannot draw the deck', () => {
  it('no browser: says how to install one or name it, and writes nothing', async () => {
    for (const argv of [
      ['export', 'a.koma', '-o', 'a.pdf'],
      ['check', 'a.koma', '--layout'],
    ]) {
      const result = await koma(argv, { files: { 'a.koma': DECK } })
      expect([result.code, result.reason], argv[0]).toEqual([2, 'no-browser'])
      expect(result.err).toContain('--browser <path>')
      expect(result.err).not.toContain('koma export needs')
      expect(result.disk.has('a.pdf')).toBe(false)
    }
  })

  it('a theme koma does not carry: names the ones it does and how to bring the theme', async () => {
    for (const argv of [
      ['export', 'a.koma', '-o', 'a.pdf'],
      ['check', 'a.koma', '--layout'],
    ]) {
      const result = await koma(argv, { files: { 'a.koma': NOT_CARRIED }, host: drawsBytes })
      expect([result.code, result.reason], argv[0]).toEqual([2, 'no-theme'])
      expect(result.err).toContain('nosuch')
      expect(result.err).toContain('koma theme copy')
      expect(result.disk.has('a.pdf')).toBe(false)
    }
    const frozen = await koma(['theme', 'freeze', 'a.koma'], {
      files: { 'a.koma': NOT_CARRIED },
      host: {
        freezeTheme: async () =>
          Promise.reject(Object.assign(Error('names the theme nosuch'), { code: 'no-theme' })),
      },
    })
    expect([frozen.code, frozen.reason]).toEqual([2, 'no-theme'])
  })

  it('CLI-006: a page asked for that the deck does not have writes no picture', async () => {
    const result = await koma(['export', 'a.koma', '--to', 'png', '--pages', '5', '-o', 'pngs'], {
      files: { 'a.koma': DECK },
      host: drawn({ pictures: [{ page: 1, png: new Uint8Array([1]) }], count: 1 }),
    })
    expect(result.code).toBe(2)
    expect([...result.disk.keys()].some((path) => path.endsWith('.png'))).toBe(false)
  })
})

describe('CLI-007: 1 when the format cannot hold the deck as drawn', () => {
  it('a page PowerPoint cannot hold ends as incomplete with the page, what and the fix, writing nothing', async () => {
    const result = await koma(['export', 'a.koma', '-o', 'a.pptx'], {
      files: { 'a.koma': DECK },
      host: drawn({
        problems: [
          { page: 3, code: 'pptx-limit', detail: 'a shape inside a column. Use HTML or PDF.' },
        ],
        findings: [],
      }),
    })
    expect([result.code, result.reason]).toEqual([1, 'incomplete'])
    expect(result.body.findings).toEqual([
      { page: 3, code: 'pptx-limit', detail: 'a shape inside a column. Use HTML or PDF.' },
    ])
    expect(result.err).toContain(
      'a.koma page 3: pptx-limit a shape inside a column. Use HTML or PDF.',
    )
    expect(result.err).toContain(
      'koma export: a.pptx cannot hold a.koma as drawn; nothing was written',
    )
    expect(result.err).not.toMatch(/\n\s+at /)
    expect(result.disk.has('a.pptx')).toBe(false)
  })
})

describe('CLI-001: 2, never 0, for a failure inside', () => {
  it('an unexpected error from drawing ends with 2 and its message', async () => {
    const result = await koma(['export', 'a.koma', '-o', 'a.pdf'], {
      files: { 'a.koma': DECK },
      host: { exportDeck: async () => Promise.reject(Error('fictional renderer fault')) },
    })
    expect([result.code, result.reason]).toEqual([2, 'internal'])
    expect(result.err).toContain('fictional renderer fault')
    expect(result.disk.has('a.pdf')).toBe(false)
  })
})
