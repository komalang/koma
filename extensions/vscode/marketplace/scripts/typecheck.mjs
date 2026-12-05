import { dirname, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { languageSource } from './language-source.mjs'

const { root: language, src } = languageSource()
const extension = resolve(import.meta.dirname, '..')
const { default: ts } = await import(
  pathToFileURL(resolve(language, 'node_modules/typescript/lib/typescript.js')).href
)
const base = ts.readConfigFile(resolve(language, 'tsconfig.json'), ts.sys.readFile)
if (base.error) throw Error(ts.flattenDiagnosticMessageText(base.error.messageText, '\n'))
const config = ts.parseJsonConfigFileContent(
  {
    compilerOptions: {
      ...base.config.compilerOptions,
      paths: { '@language/*': [resolve(src, '*')] },
      types: ['node', 'vscode'],
      typeRoots: [
        resolve(extension, 'node_modules/@types'),
        resolve(language, 'node_modules/@types'),
      ],
      noEmit: true,
    },
    include: ['src/**/*.ts'],
  },
  ts.sys,
  extension,
)
const files = [...config.fileNames, resolve(language, 'node_modules/vite/client.d.ts')]
const program = ts.createProgram(files, config.options)
const errors = [...config.errors, ...ts.getPreEmitDiagnostics(program)]
if (errors.length) {
  console.error(
    ts.formatDiagnosticsWithColorAndContext(errors, {
      getCanonicalFileName: (name) => name,
      getCurrentDirectory: () => dirname(extension),
      getNewLine: () => '\n',
    }),
  )
  process.exitCode = 1
}
