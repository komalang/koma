// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import { buildDeck } from '../core/model/deck'
import { buildHtml, deckHasSteps } from './html'

const STEPPED_DECK = [
  '[title: Build Sequence]',
  '[box #first x=5% y=25% w=40% step=1: First item]',
  '[box #second x=5% y=45% w=40% step=2 step-effect=fade: Second item]',
  '[box #third x=5% y=65% w=40% step=3 step-effect=rise: Third item]',
  '',
  '+++',
  '',
  '[title: Closing Slide]',
  '[main: Plain content without steps.]',
].join('\n')

const CODE_STEPS_DECK = [
  '[title: Code Focus]',
  '[main:',
  '```ts {1|2-3}',
  'const a = 1',
  'const b = 2',
  'const c = a + b',
  '```',
  ']',
].join('\n')

describe('deckHasSteps (EXP-004)', () => {
  it('returns false for a deck without box steps or multi-step code focus', () => {
    const plain = buildDeck('[title: Plain]\n[main:\n```ts {1}\nconst x = 1\n```\n]\n', undefined)
    expect(deckHasSteps(plain)).toBe(false)
  })

  it('returns true when any slide has stepped elements', () => {
    expect(deckHasSteps(buildDeck(STEPPED_DECK, undefined))).toBe(true)
  })

  it('returns true when any slide has multi-step code focus', () => {
    expect(deckHasSteps(buildDeck(CODE_STEPS_DECK, undefined))).toBe(true)
  })
})

describe('buildHtml step playback and share controls (EXP-004, SHR-001)', () => {
  it('EXP-004: emits .step-hidden CSS, step-aware player script, and keeps offline URL safety', async () => {
    const deck = buildDeck(STEPPED_DECK, undefined)
    const html = await buildHtml(deck, { title: 'Fictional Steps' })
    const doc = new DOMParser().parseFromString(html, 'text/html')

    expect(doc.head.querySelectorAll('style')).toHaveLength(2)
    const headFit = doc.head.querySelector('script:not([type])')?.textContent ?? ''
    expect(headFit).toContain('--fit')
    expect(html.indexOf(headFit)).toBeLessThan(html.indexOf('<body>'))
    expect(html).toContain('.player .slide .step-hidden { visibility: hidden; }')
    expect(html).toContain('const interactiveSteps = true')
    expect(html).toContain('const viewerControls = false')
    expect(html).toContain('data-step="1"')
    expect(html).toContain('data-step-effect="fade"')
    expect(html).toContain('data-step-effect="rise"')
    expect(html).not.toMatch(/(?:src|href)="(?!data:|#)/)
    expect(html).not.toMatch(/url\((?!["']?data:)/)
    expect(doc.head.querySelector('meta[property="og:title"]')).toBeNull()
    expect(doc.head.querySelector('meta[name="robots"]')).toBeNull()
  })

  it('EXP-004, SHR-001: forwards interactiveSteps and viewerControls flags to the player', async () => {
    const deck = buildDeck(STEPPED_DECK, undefined)
    const html = await buildHtml(deck, {
      title: 'Shared Deck',
      interactiveSteps: false,
      viewerControls: true,
    })

    expect(html).toContain('const interactiveSteps = false')
    expect(html).toContain('const viewerControls = true')
    expect(html).toContain('touch-action: manipulation')
    expect(html).toContain('-webkit-tap-highlight-color: transparent')
  })

  it('SHR-001: injects escaped Open Graph and robots metadata when shareMeta is provided', async () => {
    const deck = buildDeck('[title: Shared]\n', undefined)
    const payload = '"><script id="xss">alert(1)</script><meta name="injected" content="'
    const html = await buildHtml(deck, {
      title: `Quarterly ${payload}`,
      viewerControls: true,
      shareMeta: {
        imageUrl: `https://example.invalid/og.png?q=${payload}`,
        url: `https://example.invalid/s/abc?x=${payload}`,
        description: `Summary ${payload}`,
      },
    })
    const doc = new DOMParser().parseFromString(html, 'text/html')

    expect(doc.querySelector('#xss')).toBeNull()
    expect(doc.querySelector('meta[name="injected"]')).toBeNull()
    expect(doc.head.querySelector('meta[name="robots"]')?.getAttribute('content')).toBe(
      'noindex, nofollow',
    )
    expect(doc.head.querySelector('meta[property="og:type"]')?.getAttribute('content')).toBe(
      'website',
    )
    expect(doc.head.querySelector('meta[name="twitter:card"]')?.getAttribute('content')).toBe(
      'summary_large_image',
    )
    expect(doc.head.querySelector('meta[property="og:title"]')?.getAttribute('content')).toBe(
      `Quarterly ${payload}`,
    )
    expect(doc.head.querySelector('meta[property="og:description"]')?.getAttribute('content')).toBe(
      `Summary ${payload}`,
    )
    expect(doc.head.querySelector('meta[property="og:image"]')?.getAttribute('content')).toBe(
      `https://example.invalid/og.png?q=${payload}`,
    )
    expect(doc.head.querySelector('meta[property="og:url"]')?.getAttribute('content')).toBe(
      `https://example.invalid/s/abc?x=${payload}`,
    )
  })

  it('SHR-001: omits robots noindex when shareMeta.noindex is false', async () => {
    const deck = buildDeck('[title: Public]\n', undefined)
    const html = await buildHtml(deck, {
      title: 'Public Deck',
      shareMeta: { noindex: false },
    })
    const doc = new DOMParser().parseFromString(html, 'text/html')

    expect(doc.head.querySelector('meta[name="robots"]')).toBeNull()
    expect(doc.head.querySelector('meta[property="og:title"]')?.getAttribute('content')).toBe(
      'Public Deck',
    )
    expect(doc.head.querySelector('meta[property="og:image"]')).toBeNull()
    expect(doc.head.querySelector('meta[property="og:url"]')).toBeNull()
  })
})
