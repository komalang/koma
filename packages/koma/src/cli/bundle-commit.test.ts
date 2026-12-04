import { describe, expect, it } from 'vitest'
import { bundleMismatch } from './bundle-commit'

const KOMA = 'a'.repeat(40)
const OTHER = 'b'.repeat(40)
const info = (commit: unknown) => JSON.stringify({ id: 'x', commit, builtAt: 'x', display: 'x' })

describe('CLI-007 CLI-008: koma warns when the app it draws with comes from another commit', () => {
  it('says nothing when the app and koma come from the same commit', () => {
    expect(bundleMismatch(KOMA, info(KOMA), '/fictional/dist')).toBeUndefined()
  })

  it('names both commits and how to rebuild when they differ', () => {
    const warning = bundleMismatch(KOMA, info(OTHER), '/fictional/dist')
    expect(warning).toContain('b'.repeat(12))
    expect(warning).toContain('a'.repeat(12))
    expect(warning).toContain('/fictional/dist')
    expect(warning).toContain('npm run build')
    expect(warning?.endsWith('\n')).toBe(true)
  })

  it('says nothing when either side does not know its commit', () => {
    for (const koma of [undefined, '', 'unknown'])
      expect(bundleMismatch(koma, info(OTHER), '/d')).toBeUndefined()
    for (const text of [undefined, '', 'not json', 'null', '{}', info('unknown'), info(7)])
      expect(bundleMismatch(KOMA, text, '/d')).toBeUndefined()
  })
})
