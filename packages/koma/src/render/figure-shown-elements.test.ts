// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import { buildDeck } from '../core/model/deck'
import { renderSlide } from './slide'

function renderHost(
  source: string,
  options?: {
    images?: ReadonlyMap<string, string>
  },
): HTMLElement {
  const slide = buildDeck(source, undefined).slides[0]
  if (!slide) throw Error('missing page')
  const host = document.createElement('div')
  host.innerHTML = renderSlide(slide, options)
  return host
}

describe('LANG-034: shown elements inside [figure] render into .koma-figure-media', () => {
  it('LANG-034: renders [diagram] inside [figure] into .koma-figure-media and keeps caption in figcaption', () => {
    const source = [
      '[figure #flow x=10% y=10% w=60% h=50%:',
      '  [diagram:',
      '    graph LR',
      '      A --> B',
      '  ]',
      '  Signal flow',
      ']',
      '',
    ].join('\n')
    const host = renderHost(source)
    const figure = host.querySelector('.koma[data-tag="figure"]')
    expect(figure?.getAttribute('id')).toBe('flow')
    expect(figure?.getAttribute('data-figure-fit')).toBe('contain')

    const media = figure?.querySelector(':scope > .koma-figure > .koma-figure-media')
    expect(media).not.toBeNull()
    expect(media?.hasAttribute('data-chart-media')).toBe(false)
    expect(media?.querySelector('.koma[data-tag="diagram"]')).not.toBeNull()
    expect(media?.textContent).toContain('A --> B')

    const caption = figure?.querySelector(':scope > .koma-figure > figcaption')
    expect(caption?.textContent?.trim()).toBe('Signal flow')
    expect(caption?.querySelector('.koma[data-tag="diagram"]')).toBeNull()
  })

  it('LANG-034: renders [math] inside [figure] into .koma-figure-media and keeps caption in figcaption', () => {
    const source = [
      '[figure x=10% y=10% w=60%:',
      '  [math:',
      '    E = mc^2',
      '  ]',
      '  Mass-energy equivalence',
      ']',
      '',
    ].join('\n')
    const host = renderHost(source)
    const figure = host.querySelector('.koma[data-tag="figure"]')
    expect(figure?.getAttribute('data-figure-fit')).toBe('width')

    const media = figure?.querySelector(':scope > .koma-figure > .koma-figure-media')
    expect(media?.hasAttribute('data-chart-media')).toBe(false)
    expect(media?.querySelector('.koma[data-tag="math"] .math-display')).not.toBeNull()

    const caption = figure?.querySelector(':scope > .koma-figure > figcaption')
    expect(caption?.textContent?.trim()).toBe('Mass-energy equivalence')
    expect(caption?.querySelector('.koma[data-tag="math"]')).toBeNull()
  })

  it('LANG-034: renders [code] inside [figure] into .koma-figure-media and keeps caption in figcaption', () => {
    const source = [
      '[figure x=10% y=10% w=60%:',
      '  [code lang=ts:',
      '    const answer = 42',
      '  ]',
      '  Sample implementation',
      ']',
      '',
    ].join('\n')
    const host = renderHost(source)
    const media = host.querySelector('.koma[data-tag="figure"] > .koma-figure > .koma-figure-media')
    expect(media?.hasAttribute('data-chart-media')).toBe(false)
    expect(media?.querySelector('.koma[data-tag="code"] pre')).not.toBeNull()
    expect(media?.textContent).toContain('const answer = 42')

    const caption = host.querySelector('.koma[data-tag="figure"] > .koma-figure > figcaption')
    expect(caption?.textContent?.trim()).toBe('Sample implementation')
    expect(caption?.querySelector('.koma[data-tag="code"]')).toBeNull()
  })

  it('LANG-034: holds a figure whose caption is split, and draws a caption written in one run', () => {
    const split = [
      '[figure x=10% y=10% w=60%:',
      '  Lead caption',
      '  [math:',
      '    a^2 + b^2 = c^2',
      '  ]',
      '  Trailing caption',
      ']',
      '',
    ].join('\n')
    expect(renderHost(split).querySelector('figure, .koma-figure-media')).toBeNull()
    // The fix of figure-caption-split: the caption after what is shown, its parts as paragraphs.
    const source = [
      '[figure x=10% y=10% w=60%:',
      '  [math:',
      '    a^2 + b^2 = c^2',
      '  ]',
      '  Lead caption',
      '',
      '  Trailing caption',
      ']',
      '',
    ].join('\n')
    const host = renderHost(source)
    const media = host.querySelector('.koma-figure-media')
    expect(media?.querySelector('.koma[data-tag="math"]')).not.toBeNull()

    const paragraphs = [...host.querySelectorAll('figcaption > p')].map((p) =>
      p.textContent?.trim(),
    )
    expect(paragraphs).toEqual(['Lead caption', 'Trailing caption'])
  })

  it('LANG-034: omits figcaption when a figure holds only a shown element', () => {
    const source = ['[figure x=10% y=10% w=50%:', '  [code:', '    x = 1', '  ]', ']', ''].join(
      '\n',
    )
    const host = renderHost(source)
    expect(host.querySelector('.koma-figure-media .koma[data-tag="code"]')).not.toBeNull()
    expect(host.querySelector('figcaption')).toBeNull()
  })

  it('LANG-034: renders shown elements into .koma-figure-media when [figure] is nested in a box', () => {
    const source = [
      '[box x=5% y=5% w=90% h=80%:',
      '  [figure:',
      '    Caption before',
      '    [diagram:',
      '      graph TD',
      '        X --> Y',
      '    ]',
      '  ]',
      ']',
      '',
    ].join('\n')
    const host = renderHost(source)
    const media = host.querySelector(
      '.koma[data-tag="box"] .koma[data-tag="figure"] > .koma-figure > .koma-figure-media',
    )
    expect(media?.hasAttribute('data-chart-media')).toBe(false)
    expect(media?.querySelector('.koma[data-tag="diagram"]')).not.toBeNull()

    const caption = host.querySelector(
      '.koma[data-tag="box"] .koma[data-tag="figure"] > .koma-figure > figcaption',
    )
    expect(caption?.textContent?.trim()).toBe('Caption before')
    expect(caption?.querySelector('.koma[data-tag="diagram"]')).toBeNull()
  })

  it('LANG-034: preserves existing [image] figure rendering, crop, and caption', () => {
    const source = [
      '[figure #pic x=10% y=10% w=40% h=40%:',
      '  [image src="assets/sample.svg" alt="Sample plot" crop=(0, 0, 10%, 0):]',
      '  Image caption',
      ']',
      '',
    ].join('\n')
    const host = renderHost(source, {
      images: new Map([['assets/sample.svg', 'blob:sample']]),
    })
    const media = host.querySelector('.koma-figure-media')
    expect(media?.hasAttribute('data-cropped')).toBe(true)
    expect(media?.hasAttribute('data-chart-media')).toBe(false)
    expect(media?.querySelector('img')?.getAttribute('src')).toBe('blob:sample')
    expect(media?.querySelector('img')?.getAttribute('alt')).toBe('Sample plot')
    expect(host.querySelector('figcaption')?.textContent?.trim()).toBe('Image caption')
  })

  it('LANG-034: preserves existing [chart] figure rendering with data-chart-media', () => {
    const source = [
      '[figure x=0px y=0px w=600px h=400px:',
      '  [chart:',
      '    x,y',
      '    1,2',
      '    2,4',
      '  ]',
      '  Chart caption',
      ']',
      '',
    ].join('\n')
    const host = renderHost(source)
    const media = host.querySelector('.koma-figure-media')
    expect(media?.hasAttribute('data-chart-media')).toBe(true)
    expect(media?.querySelector('.koma[data-tag="chart"] .koma-chart')).not.toBeNull()
    expect(host.querySelector('figcaption')?.textContent?.trim()).toBe('Chart caption')
    expect(host.querySelector('figcaption .koma-chart')).toBeNull()
  })

  it('LANG-034: draws no [table] in a figure, which is not shown there, and keeps its caption', () => {
    const figureWithTable = [
      '[figure x=10% y=10% w=60%:',
      '  [table:',
      '    | A | B |',
      '    | --- | --- |',
      '    | 1 | 2 |',
      '  ]',
      '  Caption',
      ']',
      '',
    ].join('\n')
    const host = renderHost(figureWithTable)
    const media = host.querySelector('.koma-figure-media')
    expect(media?.innerHTML).toBe('')
    expect(host.querySelector('.koma[data-tag="table"], table')).toBeNull()
    expect(host.querySelector('figcaption')?.textContent?.trim()).toBe('Caption')
  })

  it('LANG-034: keeps both [image] and a shown element in .koma-figure-media when both are present', () => {
    const source = [
      '[figure x=10% y=10% w=60%:',
      '  [image src="assets/a.svg" alt="A":]',
      '  [code lang=ts:',
      '    const n = 1',
      '  ]',
      '  Combined caption',
      ']',
      '',
    ].join('\n')
    const host = renderHost(source, {
      images: new Map([['assets/a.svg', 'blob:a']]),
    })
    const media = host.querySelector('.koma-figure-media')
    expect(media?.hasAttribute('data-multi-media')).toBe(true)
    expect(media?.getAttribute('style')).toContain('--figure-media-cols: 2')
    expect(media?.querySelector('.koma-figure-item > img')?.getAttribute('src')).toBe('blob:a')
    expect(media?.querySelector('.koma[data-tag="code"]')).not.toBeNull()
    expect(host.querySelector('figcaption')?.textContent?.trim()).toBe('Combined caption')
  })

  it('LANG-034: lays out two [image] children side by side in equal columns with one shared caption', () => {
    const source = [
      '[figure x=10% y=10% w=80%:',
      '  [image src="assets/left.svg" alt="Left":]',
      '  [image src="assets/right.svg" alt="Right":]',
      '  Side-by-side images',
      ']',
      '',
    ].join('\n')
    const host = renderHost(source, {
      images: new Map([
        ['assets/left.svg', 'blob:left'],
        ['assets/right.svg', 'blob:right'],
      ]),
    })
    const media = host.querySelector('.koma[data-tag="figure"] > .koma-figure > .koma-figure-media')
    expect(media?.hasAttribute('data-multi-media')).toBe(true)
    expect(media?.getAttribute('style')).toContain('--figure-media-cols: 2')
    const imgs = [...(media?.querySelectorAll('img') ?? [])].map((el) => el.getAttribute('src'))
    expect(imgs).toEqual(['blob:left', 'blob:right'])
    expect(
      host.querySelectorAll('.koma[data-tag="figure"] > .koma-figure > figcaption'),
    ).toHaveLength(1)
    expect(host.querySelector('figcaption')?.textContent?.trim()).toBe('Side-by-side images')
  })

  it('LANG-034: lays out three non-image shown elements side by side without touching single-element figures', () => {
    const multi = [
      '[figure x=5% y=10% w=90%:',
      '  [math: a + b]',
      '  [code lang=ts: const x = 1]',
      '  [diagram:',
      '    graph LR',
      '      X --> Y',
      '  ]',
      '  Three panels',
      ']',
      '',
    ].join('\n')
    const multiHost = renderHost(multi)
    const multiMedia = multiHost.querySelector(
      '.koma[data-tag="figure"] > .koma-figure > .koma-figure-media',
    )
    expect(multiMedia?.hasAttribute('data-multi-media')).toBe(true)
    expect(multiMedia?.getAttribute('style')).toContain('--figure-media-cols: 3')
    expect(multiMedia?.children).toHaveLength(3)
    expect(multiHost.querySelector('figcaption')?.textContent?.trim()).toBe('Three panels')

    const single = '[figure x=10% y=10% w=60%:\n  [math: E = mc^2]\n  Single\n]\n'
    const singleHost = renderHost(single)
    const singleMedia = singleHost.querySelector(
      '.koma[data-tag="figure"] > .koma-figure > .koma-figure-media',
    )
    expect(singleMedia?.hasAttribute('data-multi-media')).toBe(false)
  })
})
