import { describe, expect, it } from 'vitest'
import { buildIframeEmbedSnippet } from './embed-snippet'

describe('EXP-004 EMB-001: read-only iframe embed snippet generator', () => {
  it('builds a responsive, sandboxed iframe snippet with escaped attributes and startPage', () => {
    const html = buildIframeEmbedSnippet({
      src: 'https://example.invalid/talks/demo.html',
      title: 'Quantum "Demo" <1>',
      startPage: 3,
      aspectRatio: '4 / 3',
    })
    expect(html).toContain('src="https://example.invalid/talks/demo.html#3"')
    expect(html).toContain('title="Quantum &quot;Demo&quot; &lt;1&gt;"')
    expect(html).toContain('loading="lazy"')
    expect(html).toContain('referrerpolicy="no-referrer"')
    expect(html).toContain('sandbox="allow-scripts allow-same-origin allow-presentation"')
    expect(html).toContain('allow="fullscreen" allowfullscreen')
    expect(html).toContain('style="width: 100%; aspect-ratio: 4 / 3; border: 0;"')
  })

  it('omits fullscreen attributes when allowFullscreen is false and accepts relative paths', () => {
    const html = buildIframeEmbedSnippet({
      src: './slides/talk.html',
      allowFullscreen: false,
    })
    expect(html).toContain('src="./slides/talk.html"')
    expect(html).not.toContain('allowfullscreen')
    expect(html).not.toContain('allow="fullscreen"')
  })

  it('rejects unsafe URL schemes and invalid options', () => {
    expect(() => buildIframeEmbedSnippet({ src: 'javascript:alert(1)' })).toThrow()
    expect(() => buildIframeEmbedSnippet({ src: 'data:text/html,hi' })).toThrow()
    expect(() => buildIframeEmbedSnippet({ src: '   ' })).toThrow()
    expect(() =>
      buildIframeEmbedSnippet({ src: 'https://example.invalid/a.html', startPage: 0 }),
    ).toThrow()
    expect(() =>
      buildIframeEmbedSnippet({
        src: 'https://example.invalid/a.html',
        aspectRatio: '16/9; background:url(x)',
      }),
    ).toThrow()
  })
})
