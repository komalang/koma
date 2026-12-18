// @vitest-environment jsdom
import * as csstree from 'css-tree'
import { afterEach, describe, expect, it } from 'vitest'
import { contrast, hexChannels } from '../../../../tests/fixtures/contrast'
import { buildDeck } from '../core/model/deck'
import { OFFICIAL_THEMES } from '../core/model/themes/official-themes'
import { readBundledCss } from './read-css.test-util'
import { renderSlide } from './slide'

/** One declaration of the slide's CSS, with what decides it in the cascade. */
type Candidate = {
  property: string
  value: string
  important: boolean
  inline: boolean
  specificity: [number, number, number]
  order: number
}

const sheet = csstree.parse(readBundledCss('packages/koma/src/render/slide.css'))

/** A selector's specificity, as Selectors Level 4 counts it for :is, :not, :has and :where. */
function specificity(selector: csstree.CssNode): [number, number, number] {
  const total: [number, number, number] = [0, 0, 0]
  const add = (other: readonly number[]) => {
    for (const k of [0, 1, 2] as const) total[k] += other[k] ?? 0
  }
  if (selector.type !== 'Selector') return total
  selector.children.forEach((part) => {
    if (part.type === 'IdSelector') total[0]++
    else if (part.type === 'ClassSelector' || part.type === 'AttributeSelector') total[1]++
    else if (part.type === 'TypeSelector' && part.name !== '*') total[2]++
    else if (part.type === 'PseudoElementSelector') total[2]++
    else if (part.type === 'PseudoClassSelector') {
      if (part.name === 'where') return
      const list = part.children?.first
      if (['is', 'not', 'has', 'matches'].includes(part.name) && list?.type === 'SelectorList') {
        const each = list.children.toArray().map(specificity)
        add(each.reduce((a, b) => (compare(a, b) >= 0 ? a : b), [0, 0, 0]))
      } else total[1]++
    }
  })
  return total
}

const compare = (a: readonly number[], b: readonly number[]) =>
  (a[0] ?? 0) - (b[0] ?? 0) || (a[1] ?? 0) - (b[1] ?? 0) || (a[2] ?? 0) - (b[2] ?? 0)

/**
 * The declarations of the slide's own CSS (outside at-rules) and of the element's `style`
 * that reach `element` for any of `properties`, winner last.
 */
function cascade(element: Element, properties: readonly string[]): Candidate[] {
  const found: Candidate[] = []
  let order = 0
  csstree.walk(sheet, {
    visit: 'Rule',
    enter(rule) {
      order++
      if (this.atrule || rule.prelude.type !== 'SelectorList') return
      const matching = rule.prelude.children
        .toArray()
        .filter((selector) => {
          try {
            return element.matches(csstree.generate(selector))
          } catch {
            return false
          }
        })
        .map(specificity)
      if (!matching.length) return
      const best = matching.reduce((a, b) => (compare(a, b) >= 0 ? a : b))
      rule.block.children.forEach((node) => {
        if (node.type !== 'Declaration' || !properties.includes(node.property)) return
        found.push({
          property: node.property,
          value: csstree.generate(node.value).trim(),
          important: !!node.important,
          inline: false,
          specificity: best,
          order,
        })
      })
    },
  })
  const inline = element.getAttribute('style') ?? ''
  for (const declaration of inline.split(';')) {
    const at = declaration.indexOf(':')
    const property = declaration.slice(0, at).trim()
    if (at < 0 || !properties.includes(property)) continue
    const raw = declaration.slice(at + 1).trim()
    found.push({
      property,
      value: raw.replace(/\s*!important$/u, ''),
      important: raw.endsWith('!important'),
      inline: true,
      specificity: [0, 0, 0],
      order: Number.POSITIVE_INFINITY,
    })
  }
  return found.sort(
    (a, b) =>
      Number(a.important) - Number(b.important) ||
      Number(a.inline) - Number(b.inline) ||
      compare(a.specificity, b.specificity) ||
      a.order - b.order,
  )
}

/** The declaration that wins for `property`, a shorthand among `also` counting as one. */
const winner = (element: Element, property: string, ...also: string[]) =>
  cascade(element, [property, ...also]).at(-1)

/** The winning value, its white space dropped, as the CSS writer compacts all but custom properties. */
const value = (element: Element, property: string, ...also: string[]) =>
  winner(element, property, ...also)?.value.replace(/\s+/gu, '')

afterEach(() => {
  document.body.replaceChildren()
})

/** The page the source draws, in the document, and the element `#id` on it. */
function drawn(source: string) {
  const deck = buildDeck(source, undefined)
  const slide = deck.slides[0]
  if (!slide) throw new Error('Expected a slide')
  const host = document.createElement('div')
  host.innerHTML = renderSlide(slide)
  document.body.append(host)
  const page = host.querySelector('.slide')
  if (!page) throw new Error('Expected the page')
  return {
    page,
    findings: deck.findings,
    at: (id: string) => {
      const element = host.querySelector(`#${id}`)
      if (!element) throw new Error(`Expected #${id}`)
      return element
    },
  }
}

const css = (text: string) => text.replace(/\s+/gu, '')

const TINT = 'color-mix(in srgb, var(--koma-primary) 10%, var(--koma-background, #fff))'
const OUTLINE = 'color-mix(in srgb, var(--koma-primary) 55%, var(--koma-background, #fff))'

/** `color-mix(in srgb, a p%, b)` worked out for two `#rrggbb` colours. */
function mix(a: string, share: number, b: string): string {
  const [x, y] = [hexChannels(a), hexChannels(b)]
  return `#${x
    .map((channel, k) => Math.round(channel * share + (y[k] ?? 0) * (1 - share)))
    .map((channel) => channel.toString(16).padStart(2, '0'))
    .join('')}`
}

describe('INS-005, LANG-041: an unstyled shape takes a light theme tint and a softer theme outline', () => {
  it('fills with the primary mixed into the background and outlines in a stronger mix, 2px solid', () => {
    const { at, page, findings } = drawn('[shape #plain type=rect w=300px h=200px: Plain]\n')
    expect(findings).toEqual([])
    const shape = at('plain')
    expect(value(shape, 'background-color', 'background')).toBe(css(TINT))
    expect(value(shape, '--shape-color')).toBe(css(OUTLINE))
    expect(value(shape, '--shape-line')).toBe(css('var(--koma-shape-border)'))
    expect(value(shape, 'border')).toBe(css('var(--shape-line) solid var(--shape-color)'))
    expect(value(page, '--koma-shape-border')).toBe(css('2px'))
    // The text keeps the body's colour: the shape's rules set none of their own.
    expect(winner(shape, 'color')).toBeUndefined()
  })

  it('reads in light and dark themes alike: body text keeps its contrast on the tint', () => {
    const tintShare = Number(/(\d+)%/u.exec(TINT)?.[1]) / 100
    const outlineShare = Number(/(\d+)%/u.exec(OUTLINE)?.[1]) / 100
    const themes = [
      { primary: '#2563eb', background: '#ffffff', text: '#000000' },
      ...Object.values(OFFICIAL_THEMES).flatMap((theme) => {
        const primary = /--koma-primary:\s*(#[0-9a-f]{6})/iu.exec(theme)?.[1]
        return primary ? [{ primary, background: '#ffffff', text: '#000000' }] : []
      }),
      // A dark theme: light text on a near-black page with a light primary.
      { primary: '#60a5fa', background: '#111827', text: '#f9fafb' },
    ]
    expect(themes.length).toBeGreaterThan(2)
    for (const { primary, background, text } of themes) {
      const fill = mix(primary, tintShare, background)
      expect(contrast(text, fill), `${primary} on ${background}`).toBeGreaterThanOrEqual(7)
      // The outline stands apart from the fill it bounds.
      const outline = mix(primary, outlineShare, background)
      expect(contrast(outline, fill), `${primary} on ${background}`).toBeGreaterThan(1.5)
    }
  })
})

describe('INS-005: classes and an element style still decide a shape’s look', () => {
  const classed = (classes: string) => {
    const { at, findings } = drawn(`[shape #s ${classes} type=rect w=300px h=200px: S]\n`)
    expect(findings).toEqual([])
    return at('s')
  }

  it('colour classes pick the outline colour', () => {
    expect(value(classed('.primary'), '--shape-color')).toBe(css('var(--koma-primary)'))
    expect(value(classed('.secondary'), '--shape-color')).toBe(
      css('var(--koma-secondary, var(--koma-primary))'),
    )
    expect(value(classed('.muted'), '--shape-color')).toBe(css('var(--koma-muted)'))
    expect(value(classed('.accent'), '--shape-color')).toBe(
      css('var(--koma-accent, var(--koma-primary))'),
    )
  })

  it('thick and outline double the shape’s own outline, and dashed dashes it', () => {
    expect(value(classed('.thick'), '--shape-line')).toBe(css('calc(2 * var(--koma-shape-border))'))
    expect(value(classed('.outline'), 'border-width', 'border')).toBe(
      css('calc(2 * var(--koma-shape-border))'),
    )
    expect(value(classed('.dashed'), 'border-style', 'border')).toBe(css('dashed'))
  })

  it('tint, fill, bar and card replace the default fill', () => {
    expect(value(classed('.tint'), 'background-color', 'background')).toBe(
      css('color-mix(in srgb, var(--shape-color) 14%, transparent)'),
    )
    expect(value(classed('.fill'), 'background-color', 'background')).toBe(
      css('var(--shape-color)'),
    )
    expect(value(classed('.bar'), 'background-color', 'background')).toBe(
      css('color-mix(in srgb, var(--shape-color) 8%, transparent)'),
    )
    expect(value(classed('.card'), 'background-color', 'background')).toBe(
      css('var(--koma-background)'),
    )
  })

  it('an element style wins: no fill and no line, or its own colour and width', () => {
    const { at, findings } = drawn(
      '[shape #bare style="background-color: transparent; border-style: none" type=rect w=300px h=200px: Bare]\n' +
        '[shape #own .primary style="background-color: #ffeecc; border-color: #aa0000; border-width: 5px" type=rect w=300px h=200px: Own]\n',
    )
    expect(findings).toEqual([])
    const bare = at('bare')
    expect(winner(bare, 'background-color', 'background')).toMatchObject({
      inline: true,
      value: 'transparent',
    })
    expect(winner(bare, 'border-style', 'border')).toMatchObject({ inline: true, value: 'none' })
    const own = at('own')
    expect(value(own, 'background-color', 'background')).toBe(css('#ffeecc'))
    expect(value(own, 'border-color', 'border')).toBe(css('#aa0000'))
    expect(value(own, 'border-width', 'border')).toBe(css('5px'))
  })
})

describe('INS-003, INS-004, LANG-031: lines and curves keep their own look', () => {
  it('a line and a curve are drawn in the text colour, 3px, with no fill', () => {
    const { at, page, findings } = drawn(
      '[line #l x1=0px y1=0px x2=400px y2=0px:]\n[curve #c f="x" range=(0, 1):]\n[line #t .thick x1=0px y1=100px x2=400px y2=100px:]\n',
    )
    expect(findings).toEqual([])
    expect(value(page, '--koma-shape-line')).toBe(css('3px'))
    for (const id of ['l', 'c']) {
      const element = at(id)
      expect(value(element, '--shape-color'), id).toBe(css('currentColor'))
      expect(value(element, '--shape-line'), id).toBe(css('var(--koma-shape-line)'))
      expect(value(element, 'background-color', 'background'), id).not.toBe(css(TINT))
    }
    expect(value(at('t'), '--shape-line')).toBe(css('calc(2 * var(--koma-shape-line))'))
  })
})
