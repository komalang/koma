import { describe, expect, it } from 'vitest'
import { safeUrl } from './html'

describe('safeUrl', () => {
  it('RND-002: keeps relative, http, https and mailto URLs', () => {
    expect(safeUrl('figs/wave.svg')).toBe('figs/wave.svg')
    expect(safeUrl(' https://example.com/a b ')).toBe('https://example.com/a b')
    expect(safeUrl('mailto:someone@example.com')).toBe('mailto:someone@example.com')
  })

  it('RND-002: refuses script URLs however the browser would read them', () => {
    for (const url of [
      'javascript:alert(1)',
      'JaVaScRiPt:alert(1)',
      '\u0001javascript:alert(1)',
      '\u0000 \u001fjavascript:alert(1)',
      'java\tscript:alert(1)',
      'java\nscript:alert(1)',
      'vbscript:x',
      'data:text/html,x',
    ]) {
      expect(safeUrl(url), JSON.stringify(url)).toBeNull()
    }
  })
})
