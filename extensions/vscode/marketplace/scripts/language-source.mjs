import { execFileSync } from 'node:child_process'
import { existsSync, realpathSync } from 'node:fs'
import { resolve, sep } from 'node:path'

export function languageSource() {
  const checkout = process.env.KOMA_LANGUAGE_CHECKOUT
  const sha = process.env.KOMA_LANGUAGE_SHA
  if (!checkout || !/^[a-f0-9]{40}$/.test(sha ?? ''))
    throw Error('Set KOMA_LANGUAGE_CHECKOUT and KOMA_LANGUAGE_SHA to the reviewed language source')
  const root = realpathSync(checkout)
  const git = (...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8' }).trim()
  if (
    git('rev-parse', '--show-toplevel') !== root ||
    git('rev-parse', 'HEAD') !== sha ||
    git('status', '--porcelain', '--untracked-files=no')
  )
    throw Error('The language checkout is not clean at the reviewed SHA')
  const src = resolve(root, 'packages/koma/src')
  const renderer = resolve(src, 'render/slide.ts')
  if (!existsSync(renderer) || realpathSync(renderer) !== renderer)
    throw Error('The checkout must contain the authored packages/koma/src renderer')
  git('ls-files', '--error-unmatch', 'packages/koma/src/render/slide.ts')
  const monorepo = existsSync(resolve(root, 'src/app'))
  if (monorepo && process.env.KOMA_LOCAL_REHEARSAL !== '1')
    throw Error('The monorepo can only be built with KOMA_LOCAL_REHEARSAL=1')
  return { root, src, sha, layout: monorepo ? 'monorepo-rehearsal' : 'public' }
}

export function assertSourceBoundary(path, { root, src }, extension) {
  const input = realpathSync(path)
  const allowed = [resolve(root, 'packages/koma'), resolve(root, 'scripts'), resolve(root, 'node_modules'), extension]
  if (
    !allowed.some((dir) => input.startsWith(dir + sep)) ||
    /[\\/]node_modules[\\/](?:@komalang[\\/]|playwright(?:-[^\\/]+)?[\\/])/.test(input)
  )
    throw Error(`Out-of-scope extension build input: ${input}`)
}
