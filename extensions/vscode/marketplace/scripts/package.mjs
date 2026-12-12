import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

const extension = resolve(import.meta.dirname, '..')
const args = process.argv.slice(2)
if (args.length && (args.length !== 2 || args[0] !== '--out' || !args[1]))
  throw Error('Usage: npm run package:vsix -- [--out PATH]')
const stamp = JSON.parse(readFileSync(resolve(extension, 'dist/build-info.json'), 'utf8'))
if (stamp.languageLayout === 'monorepo-rehearsal') {
  if (process.env.KOMA_LOCAL_REHEARSAL !== '1' || !args[1]?.endsWith('.rehearsal.vsix'))
    throw Error('Use KOMA_LOCAL_REHEARSAL=1 and a .rehearsal.vsix path for a local monorepo build')
} else if (stamp.languageLayout !== 'public') {
  throw Error('Build the extension from the reviewed language checkout before packaging')
}
const [commit, epoch] = execFileSync('git', ['show', '-s', '--format=%H%n%ct', 'HEAD'], {
  cwd: extension,
  encoding: 'utf8',
})
  .trim()
  .split('\n')
if (stamp.commit !== commit)
  throw Error('Rebuild the extension from the current commit before packaging')
execFileSync(
  process.execPath,
  [
    resolve(extension, 'node_modules/@vscode/vsce/vsce'),
    'package',
    '--no-dependencies',
    '--baseImagesUrl',
    'https://raw.githubusercontent.com/komalang/koma/main/extensions/vscode/marketplace',
    ...args,
  ],
  {
    cwd: extension,
    env: { ...process.env, SOURCE_DATE_EPOCH: epoch },
    stdio: 'inherit',
  },
)
