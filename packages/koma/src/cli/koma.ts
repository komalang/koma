/**
 * `koma`, the language's command line (ADR-0019, CLI-001): eleven one-word commands. `new`,
 * `lint`, `format`, `check` and `parse` run on the language core alone, shaped as Biome's commands
 * are; `import`, `export`, `pack`, `theme` and `mcp` read and write files around it; `lsp` serves
 * the core to editors (CLI-018). It reads and
 * writes through `Env`, so the same code runs on disk and in tests. This file holds each
 * command's usage and options and reads the arguments; each command runs in its own module under
 * `commands/`. What knows the KomaDocs app lives under `komadocs` (ADR language-boundary).
 */

import { parseArgs } from 'node:util'
import { registerMigrations } from '../core/lang/format/migration-notes'
import { SHIPPED_THEMES } from '../core/model/themes/theme'
import { readText } from '../io/public/text-format'
import { check } from './commands/check'
import { type Env, exitCode, Failure, readBytes, versionOf } from './commands/common'
import { convert } from './commands/convert'
import { copyTheme } from './commands/copy-theme'
import { format } from './commands/format'
import { freezeTheme } from './commands/freeze-theme'
import { importDocument } from './commands/import-document'
import { lint } from './commands/lint'
import { lsp } from './commands/lsp'
import { mcp } from './commands/mcp'
import { create } from './commands/new'
import { pack } from './commands/pack'
import { parse } from './commands/parse'

// The command line says the notes on old forms at once (LANG-040).
registerMigrations()

export type { Env } from './commands/common'

/** Each command, how it is used, and the only options it takes (CLI-001). */
const COMMANDS = {
  new: {
    usage:
      'koma new <file> [--name <name>] [--type slide|article|poster] [--size 16:9|4:3|A4|…] [--json]   write a new document',
    options: ['name', 'type', 'kind', 'size', 'json'],
  },
  import: {
    usage:
      'koma import <file.md|.qmd|.tex|.html|.pptx|.odp|.pdf> [-o <new.koma|new.komadoc>] [--from marp|slidev|quarto|markdown|gfm|commonmark|pandoc|beamer|reveal|remark|pdf] [--json]   write another format as Koma source; Markdown, Marp, Slidev and Quarto keep their text and the format and flavour are read from the file when --from is left out; LaTeX Beamer, Reveal.js and remark slides are read statically; PowerPoint, OpenDocument and PDF presentations with pictures need -o <new.komadoc>',
    options: ['out', 'from', 'json'],
  },
  export: {
    usage:
      'koma export <file> -o <out> [--to html|pdf|pptx|png] [--handout slides|notes|2|4] [--include-skipped] [--steps] [--pages 1,3-4] [--browser <path>] [--force] [--json]   draw the document into HTML, PDF or PowerPoint, chosen by the ending of -o, or with --to png a picture per page into a folder (needs a browser)',
    options: [
      'to',
      'out',
      'handout',
      'include-skipped',
      'steps',
      'pages',
      'browser',
      'force',
      'json',
    ],
  },
  pack: {
    usage:
      'koma pack <file> -o <out.komadoc> [--cover [--browser <path>]] [--force] [--json]   collect the document and the local files it uses into one .komadoc, without drawing; a package keeps its cover, and --cover draws the first page as a new one (needs a browser)',
    options: ['out', 'cover', 'browser', 'force', 'json'],
  },
  check: {
    usage:
      'koma check <file> [--write [--unsafe]] [--layout [--browser <path>]] [--json]   lint and format together; --write applies the fixes that keep the meaning and the standard form; --unsafe also applies those that may change it; --layout draws a .koma document too (needs a browser)',
    options: ['write', 'unsafe', 'layout', 'browser', 'json'],
  },
  lint: {
    usage: 'koma lint <file> [--json]   report what the linter finds (.komadoc: source only)',
    options: ['json'],
  },
  format: {
    usage:
      'koma format <file> [--write] [--json]   check standard form (LANG-019); --write updates the file',
    options: ['write', 'json'],
  },
  parse: {
    usage: 'koma parse <file> [--json]   print the Koma AST',
    options: ['json'],
  },
  theme: {
    usage: `koma theme copy <${SHIPPED_THEMES.join('|')}|theme.koma> -o <new-folder> [--json]   create an editable local theme copy
  koma theme freeze <file.koma> [--if-digest <hash>] [--json]   copy and pin a validated theme (needs npm run build)`,
    options: ['out', 'if-digest', 'if-version', 'json'],
  },
  mcp: {
    usage: 'koma mcp <file>…   start an MCP stdio server over the named files (MCP-001, MCP-011)',
    options: [],
  },
  lsp: {
    usage:
      'koma lsp [--stdio]   start a Language Server over standard input and output for editors: problems, formatting, outline, completion and hover (CLI-018)',
    options: ['stdio'],
  },
} as const satisfies Record<string, { usage: string; options: readonly string[] }>

/** The options each `koma theme` action takes. */
const THEME_OPTIONS = {
  copy: ['out', 'json', 'help'],
  freeze: ['if-digest', 'if-version', 'json', 'help'],
} as const satisfies Record<string, readonly string[]>

const isCommand = (name: string): name is keyof typeof COMMANDS => Object.hasOwn(COMMANDS, name)

const USAGE = `Usage: koma <command> <file> [options]

${Object.values(COMMANDS)
  .map((c) => `  ${c.usage}`)
  .join('\n')}

Exit codes: 0 done, 1 a condition not met (findings, not formatted), 2 usage or I/O error.

Writing Koma: llms.txt and llms-full.txt ship with this package. Over \`koma mcp\`, an agent reads
them as koma://reference/quick and koma://reference/full, or with the koma_get_reference tool.
`

/** Runs one command; resolves to its exit code (CLI-001). Never throws. */
export async function run(argv: readonly string[], env: Env): Promise<number> {
  const [command, ...rest] = argv
  let json = rest.includes('--json')
  let file: string | undefined
  try {
    if (!command || command === '--help' || command === '-h' || command === 'help') {
      env.stdout(USAGE)
      return command ? 0 : 2
    }
    if (!isCommand(command)) throw new Failure('usage', `koma: no command named ${command}`)
    const { values, positionals, tokens } = parseArgs({
      args: rest,
      allowPositionals: true,
      tokens: true,
      options: {
        help: { type: 'boolean', short: 'h' },
        json: { type: 'boolean' },
        write: { type: 'boolean' },
        unsafe: { type: 'boolean' },
        from: { type: 'string' },
        name: { type: 'string' },
        type: { type: 'string' },
        kind: { type: 'string' },
        size: { type: 'string' },
        'if-digest': { type: 'string' },
        'if-version': { type: 'string' },
        to: { type: 'string' },
        out: { type: 'string', short: 'o' },
        handout: { type: 'string' },
        'include-skipped': { type: 'boolean' },
        steps: { type: 'boolean' },
        force: { type: 'boolean' },
        pages: { type: 'string' },
        layout: { type: 'boolean' },
        browser: { type: 'string' },
        stdio: { type: 'boolean' },
        cover: { type: 'boolean' },
      },
    })
    // Only the options this command takes: one it would ignore is refused before anything is
    // read or written, so `--write` or `--if-version` never goes unheeded.
    const taken: readonly string[] = COMMANDS[command].options
    for (const token of tokens)
      if (token.kind === 'option' && token.name !== 'help' && !taken.includes(token.name))
        throw new Failure('usage', `koma ${command}: no option ${token.rawName} here`)
    if (values.help) {
      env.stdout(`Usage: ${COMMANDS[command].usage}\n`)
      return 0
    }
    json = values.json ?? false
    const legacyDigest = values['if-version']
    if (values['if-digest'] !== undefined && legacyDigest !== undefined)
      throw new Failure('usage', `koma ${command}: use --if-digest once`)
    const ifDigest = values['if-digest'] ?? legacyDigest
    if (legacyDigest !== undefined)
      env.stderr(`koma ${command}: note: --if-version is now --if-digest\n`)
    const formatOptions = {
      write: values.write ?? false,
      json,
    }
    file = positionals[0]
    if (command === 'mcp') return await mcp(env, positionals)
    if (command === 'lsp') {
      if (positionals.length > 0)
        throw new Failure('usage', 'koma lsp: no file; the editor sends it')
      return await lsp(env)
    }
    if (command === 'theme') {
      const [action, themeFile, ...extra] = positionals
      file = themeFile
      if (!action || !Object.hasOwn(THEME_OPTIONS, action))
        throw new Failure('usage', `koma theme: copy or freeze, not ${action ?? 'nothing'}`)
      const takes: readonly string[] = THEME_OPTIONS[action as keyof typeof THEME_OPTIONS]
      for (const token of tokens)
        if (token.kind === 'option' && !takes.includes(token.name))
          throw new Failure('usage', `koma theme ${action}: no option ${token.rawName} here`)
      if (!themeFile || extra.length > 0)
        throw new Failure('usage', `koma theme ${action}: one file`)
      if (/\.komadoc$/i.test(themeFile))
        throw new Failure('usage', 'koma: .komadoc does not support this command')
      if (action === 'copy') return await copyTheme(env, themeFile, values.out, json)
      return await freezeTheme(env, themeFile, ifDigest, json)
    }
    if (file && /\.komadoc$/i.test(file)) {
      if (
        positionals.length !== 1 ||
        (command !== 'check' &&
          command !== 'lint' &&
          command !== 'format' &&
          command !== 'parse' &&
          command !== 'export' &&
          command !== 'pack')
      )
        throw new Failure('usage', 'koma: .komadoc does not support this command')
      const bytes = readBytes(env, file)
      let opened: Awaited<ReturnType<typeof import('../io/public/komadoc-archive').readKomaDoc>>
      try {
        const { readKomaDoc } = await import('../io/public/komadoc-archive')
        opened = await readKomaDoc(bytes)
      } catch {
        throw new Failure('io', `koma: ${file} is not a valid .komadoc package`)
      }
      const packageSource = {
        ...readText(opened.source),
        version: versionOf(bytes),
        bytes,
        assets: opened.assets,
        rawSource: opened.source,
        ...(opened.preview ? { preview: opened.preview } : {}),
      }
      if (command === 'lint') return await lint(env, file, json, packageSource)
      if (command === 'parse') return parse(env, file, json, packageSource)
      if (command === 'check')
        return await check(
          env,
          file,
          {
            layout: values.layout ?? false,
            write: values.write ?? false,
            unsafe: values.unsafe ?? false,
            json,
            browser: values.browser,
          },
          packageSource,
        )
      if (command === 'export')
        return await convert(
          env,
          file,
          {
            to: values.to,
            out: values.out,
            handout: values.handout,
            includeSkipped: values['include-skipped'],
            steps: values.steps,
            pages: values.pages,
            browser: values.browser,
            force: values.force ?? false,
            json,
          },
          packageSource,
        )
      if (command === 'pack')
        return await pack(env, file, values.out, values.force ?? false, json, packageSource, {
          cover: values.cover ?? false,
          browser: values.browser,
        })
      return await format(env, file, formatOptions, packageSource)
    }
    if (!file || positionals.length > 1) throw new Failure('usage', `koma ${command}: one file`)
    if (command === 'import') return await importDocument(env, file, values.from, values.out, json)
    if (command === 'export')
      return await convert(env, file, {
        to: values.to,
        out: values.out,
        handout: values.handout,
        includeSkipped: values['include-skipped'],
        steps: values.steps,
        pages: values.pages,
        browser: values.browser,
        force: values.force ?? false,
        json,
      })
    if (command === 'pack')
      return await pack(env, file, values.out, values.force ?? false, json, undefined, {
        cover: values.cover ?? false,
        browser: values.browser,
      })
    if (command === 'new') {
      if (values.type && values.kind) throw new Failure('usage', 'koma new: choose --type once')
      return create(env, file, values.name, values.size, json, values.type ?? values.kind)
    }
    if (command === 'lint') return await lint(env, file, json)
    if (command === 'parse') return parse(env, file, json)
    if (command === 'check')
      return await check(env, file, {
        layout: values.layout ?? false,
        write: values.write ?? false,
        unsafe: values.unsafe ?? false,
        json,
        browser: values.browser,
      })
    if (command === 'format') return await format(env, file, formatOptions)
    throw new Failure('internal', `koma: ${command} is listed but not run`)
  } catch (error) {
    const failure =
      error instanceof Failure
        ? error
        : error instanceof TypeError && 'code' in error // parseArgs
          ? new Failure('usage', error.message)
          : new Failure('internal', String(error instanceof Error ? error.message : error))
    const body = { file, reason: failure.reason, message: failure.message, ...failure.more }
    if (json) env.stdout(`${JSON.stringify(body)}\n`)
    env.stderr(`${failure.message}\n${failure.reason === 'usage' ? USAGE : ''}`)
    return exitCode(failure)
  }
}
