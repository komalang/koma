// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import { readText } from '../core/lang/text'
import { buildDeck, shownDeck, shownIndex } from '../core/model/deck'
import { renderSlide } from './slide'

// Skip belongs to a page; paginate controls only number visibility.
const source = (skipped: number[] = [], hidden: number[] = []) =>
  '===\ntitle: Fictional pagination review\npaginate: true\n===\n' +
  [0, 1, 2]
    .map(
      (index) =>
        `---\nid: page-${index + 1}\n${skipped.includes(index) ? 'skip: true\n' : ''}` +
        `${hidden.includes(index) ? 'paginate: false\n' : ''}---\n` +
        `[title: Page ${index + 1}]\n[subtitle: Evidence[^b] and context[^a]]\n` +
        '[^a]: First defined reference.\n[^b]: Second defined reference.\n',
    )
    .join('+++\n')

const build = (text: string, previous?: ReturnType<typeof buildDeck>) => buildDeck(text, previous)
const counts = (deck: ReturnType<typeof build>) =>
  shownDeck(deck).slides.map((slide) => [slide.values?.page, slide.values?.pages])
const numberText = (slide: ReturnType<typeof build>['slides'][number] | undefined) => {
  if (!slide) throw new Error('Missing page')
  const container = document.createElement('div')
  container.innerHTML = renderSlide(slide)
  return container.querySelector('.page-counter')?.textContent?.replace(/\s+/g, ' ').trim()
}

describe('SLD-008: canonical page pagination', () => {
  it.each([
    [
      'first',
      [0],
      [
        [1, 2],
        [2, 2],
      ],
    ],
    [
      'middle',
      [1],
      [
        [1, 2],
        [2, 2],
      ],
    ],
    [
      'last',
      [2],
      [
        [1, 2],
        [2, 2],
      ],
    ],
    ['all', [0, 1, 2], []],
  ] as const)(
    '%s skip excludes only those pages from shown output and its count',
    (_name, skipped, expected) => {
      const deck = build(source([...skipped]))
      expect(deck.slides).toHaveLength(3) // Editing retains every authored page.
      expect(deck.slides.map((slide) => slide.skip === true)).toEqual(
        [0, 1, 2].map((index) => skipped.some((at) => at === index)),
      )
      expect(counts(deck)).toEqual(expected)
      expect(deck.findings?.filter((finding) => finding.code === 'unknown-setting')).toEqual([])
    },
  )

  it('LANG-002: paginate false hides only the number and retains the page in the total', () => {
    const deck = build(source([], [1]))
    expect(counts(deck)).toEqual([
      [1, 3],
      [2, 3],
      [3, 3],
    ])
    expect(numberText(deck.slides[1])).toBeUndefined()
    expect(deck.slides.some((slide) => slide.skip)).toBe(false)
  })

  it('visible first, middle and last pages render current / total', () => {
    expect(build(source()).slides.map(numberText)).toEqual(['1 / 3', '2 / 3', '3 / 3'])
  })

  it('number visibility never changes the non-skipped ordinal', () => {
    const deck = build(source([0], [1]))
    expect(counts(deck)).toEqual([
      [1, 2],
      [2, 2],
    ])
    expect(numberText(deck.slides[1])).toBeUndefined()
    expect(numberText(deck.slides[2])).toBe('2 / 2')
  })

  it('skip then unskip rebuilds counts and presentation start while retaining authored text', () => {
    const original = source()
    const first = build(original)
    const skipped = build(source([1]), first)
    expect(counts(skipped)).toEqual([
      [1, 2],
      [2, 2],
    ])
    expect(shownIndex(skipped, 1)).toBe(1) // Start from the next shown page.
    const restored = build(original, skipped)
    expect(counts(restored)).toEqual([
      [1, 3],
      [2, 3],
      [3, 3],
    ])
    expect(restored.slides.map((slide) => slide.content.text)).toEqual(
      first.slides.map((slide) => slide.content.text),
    )
  })

  it('LANG-020: page skip takes literal booleans; unsupported values remain diagnosable', () => {
    const text = source().replace(
      'id: page-1\n',
      'id: page-1\nskip: perhaps\nfuture-key: untouched\n',
    )
    const read = readText(text)
    expect(read.findings).toContainEqual(
      expect.objectContaining({ code: 'bad-value', detail: 'skip: perhaps' }),
    )
    expect(read.findings).toContainEqual(
      expect.objectContaining({ code: 'unknown-setting', detail: 'future-key' }),
    )
    expect(counts(build(text))).toEqual([
      [1, 3],
      [2, 3],
      [3, 3],
    ])
  })

  it('LANG-020: false is a page-local switch; deck skip is out of scope', () => {
    const text = source()
      .replace('paginate: true\n===', 'paginate: true\nskip: true\n===')
      .replace('id: page-1\n', 'id: page-1\nskip: false\n')
    const deck = build(text)
    expect(deck.slides.some((slide) => slide.skip)).toBe(false)
    expect(deck.findings).toContainEqual(
      expect.objectContaining({ code: 'setting-out-of-scope', detail: 'skip' }),
    )
  })

  it('SLD-008: excluded editing pages keep the next ordinal but never display n / 0 or n beyond N', () => {
    const last = build(source([2]))
    expect(last.slides[2]?.values).toMatchObject({ page: 3, pages: 2 })
    expect(numberText(last.slides[2])).toBeUndefined()
    const all = build(source([0, 1, 2]))
    expect(all.slides.map(numberText)).toEqual([undefined, undefined, undefined])
    const consecutive = build(source([0, 1]))
    expect(counts(consecutive)).toEqual([[1, 1]])
  })

  it('RND-014: skip invalidates cached rendering even when the content, ordinal and total agree', () => {
    const first = build(source([1]))
    expect(numberText(first.slides[1])).toBeUndefined()
    const swapped = build(source([2]), first)
    expect(numberText(swapped.slides[1])).toBe('2 / 2')
    expect(numberText(swapped.slides[2])).toBeUndefined()
  })
})
