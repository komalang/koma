// The editor ships the unmodified regular and bold faces from a pinned upstream release.
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

const source = 'https://github.com/JetBrains/JetBrainsMono/releases/tag/v2.304'
const directory = 'fonts/editor'
const faces = {
  'jetbrains-mono-regular.woff2':
    'a9cb1cd82332b23a47e3a1239d25d13c86d16c4220695e34b243effa999f45f2',
  'jetbrains-mono-bold.woff2': 'c503cc5ec5f8b2c7666b7ecda1adf44bd45f2e6579b2eba0fc292150416588a2',
}

export function editorFontAssets(root) {
  const files = Object.entries(faces).map(([name, sha256]) => {
    const file = join(directory, name)
    const bytes = readFileSync(join(root, 'public', file))
    if (
      bytes.toString('ascii', 0, 4) !== 'wOF2' ||
      createHash('sha256').update(bytes).digest('hex') !== sha256
    )
      throw new Error(`Unexpected editor font bytes: ${name}`)
    return `${directory}/${name}`
  })
  const license = readFileSync(join(root, 'public', directory, 'OFL.txt'), 'utf8')
  if (
    createHash('sha256').update(license).digest('hex') !==
    '30f0c136e3c88e422d0791acd97238870f9054a9729bc34cf2ff0d4ed8cac4ad'
  )
    throw new Error('Unexpected JetBrains Mono licence')
  return {
    files,
    notices: ['JetBrains Mono 2.304 (OFL-1.1)', `Source: ${source}`, '', license.trimEnd()].join(
      '\n',
    ),
  }
}
