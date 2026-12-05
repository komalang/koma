import { existsSync, readFileSync } from 'node:fs'
import { lsp } from '@language/cli/commands/lsp'
import { registerMigrations } from '@language/core/lang/format/migration-notes'

const forbidden = () => {
  throw new Error('The Koma language server cannot write files.')
}

registerMigrations()
lsp({
  read: readFileSync,
  exists: existsSync,
  write: forbidden,
  makeFolder: forbidden,
  stdin: process.stdin,
  stdout: (text) => {
    process.stdout.write(text)
  },
  stderr: (text) => {
    process.stderr.write(text)
  },
}).then(
  (code) => {
    process.exitCode = code
  },
  (error: unknown) => {
    console.error(error instanceof Error ? error.message : String(error))
    process.exitCode = 1
  },
)
