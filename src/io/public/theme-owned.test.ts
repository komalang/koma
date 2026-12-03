import { describe, expect, it } from 'vitest'
import { validateOwnedTheme } from './theme-owned'

const root = `themes/koma-snapshot-${'a'.repeat(64)}`
const file = (path: string, bytes = new TextEncoder().encode('theme')) => ({
  path: `${root}/${path}`,
  bytes,
})

describe('SLD-009: owned preset theme resources', () => {
  it('accepts an empty set or a portable source and supported resources', () => {
    expect(() => validateOwnedTheme()).not.toThrow()
    expect(() => validateOwnedTheme([file('theme.koma'), file('assets/figure.svg')])).not.toThrow()
  })
  it.each([
    [file('figure.svg')],
    [file('theme.koma'), file('../outside.svg')],
    [file('theme.koma'), file('run.js')],
    [file('theme.koma'), file('figure.svg'), file('FIGURE.svg')],
    [file('theme.koma'), file('assets/a.svg'), file('ASSETS/b.svg')],
    [file('theme.koma'), file('images.svg'), file('images.svg/a.png')],
    [file('theme.koma', new Uint8Array([0xff]))],
  ])('rejects invalid or ambiguous owned resource trees', (...files) => {
    expect(() => validateOwnedTheme(files)).toThrow()
  })
})
