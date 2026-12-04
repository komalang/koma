// @vitest-environment jsdom
import fc from 'fast-check'
import { type DefaultTreeAdapterMap, parseFragment } from 'parse5'
import { describe, expect, it } from 'vitest'
import { loaded } from '../../../../tests/unit/time-limit'
import { buildDeck } from '../core/model/deck'
import { cleanSvg } from './diagram/diagram'
import { renderSlide } from './slide'

type Node = DefaultTreeAdapterMap['childNode']

const options = { seed: 20261028, numRuns: 500 }

/** The scheme a browser would see: it drops leading spaces and controls, and tabs and newlines anywhere. */
function browserScheme(url: string): string | undefined {
  let from = 0
  while (from < url.length && url.charCodeAt(from) <= 0x20) from++
  const cleaned = url.slice(from).replace(/[\t\n\r]/g, '')
  return /^([a-z][a-z0-9+.-]*):/i.exec(cleaned)?.[1]?.toLowerCase()
}

/** Everything in rendered HTML that could run script when the slide is shown. */
function dangers(html: string): string[] {
  const found: string[] = []
  const visit = (node: Node) => {
    if ('tagName' in node) {
      if (
        ['script', 'iframe', 'object', 'embed', 'base', 'form', 'meta', 'style', 'link'].includes(
          node.tagName,
        )
      ) {
        found.push(`<${node.tagName}>`)
      }
      for (const { name, value } of node.attrs) {
        if (name.toLowerCase().startsWith('on')) found.push(`${name}=`)
        if (['href', 'src', 'xlink:href', 'action', 'formaction'].includes(name.toLowerCase())) {
          const scheme = browserScheme(value)
          if (scheme && !['http', 'https', 'mailto'].includes(scheme))
            found.push(`${name}=${scheme}:`)
        }
      }
    }
    if ('childNodes' in node) for (const child of node.childNodes) visit(child as Node)
    if ('content' in node && node.content)
      for (const child of node.content.childNodes) visit(child as Node)
  }
  for (const node of parseFragment(html).childNodes) visit(node as Node)
  return found
}

const hostileUrl = fc.constantFrom(
  'javascript:alert(1)',
  'JaVaScRiPt:alert(1)',
  ' javascript:alert(1)',
  '\u0001javascript:alert(1)',
  'java\tscript:alert(1)',
  'vbscript:msgbox(1)',
  'data:text/html,<script>alert(1)</script>',
  'javascript&#58;alert(1)',
  '&#106;avascript:alert(1)',
  'https://example.com/ok',
  'figs/wave.svg',
)
const hostileText = fc.constantFrom(
  '<script>alert(1)</script>',
  '<img src=x onerror=alert(1)>',
  '<a href="javascript:alert(1)">x</a>',
  '"><svg onload=alert(1)>',
  "' onmouseover='alert(1)",
  '<iframe src="javascript:alert(1)"></iframe>',
  '<style>body { display: none }</style>',
  '<form action="javascript:alert(1)"><button formaction="javascript:alert(1)">x</button></form>',
  '<svg><a xlink:href="javascript:alert(1)"><text>x</text></a></svg>',
  '<math><mi xlink:href="javascript:alert(1)">x</mi></math>',
  '<img src="data:image/svg+xml,<svg onload=alert(1)>">',
  '<b title="<koma-slot data-slot=0></koma-slot>">x</b>',
  '<div><b>unclosed',
  '</div></section><script>alert(1)</script>',
)
const attributeText = fc.constantFrom('a"b', "a'b", 'a>b', 'a<b', 'x onclick=alert(1)', 'a&b')
const tex = fc.constantFrom(
  '\\href{javascript:alert(1)}{x}',
  '\\url{javascript:alert(1)}',
  '\\htmlClass{x" onclick="alert(1)}{y}',
  '\\includegraphics{javascript:alert(1)}',
  'x^2',
)

const piece = fc.oneof(
  hostileText,
  hostileUrl.map((url) => `[link](${url})`),
  hostileUrl.map((url) => `[link](<${url}>)`),
  hostileUrl.map((url) => `![image](${url})`),
  hostileUrl.map((url) => `<${url}>`),
  hostileUrl.map((url) => `[ref]\n\n[ref]: ${url}`),
  tex.map((t) => `$${t}$`),
  tex.map((t) => `$$\n${t}\n$$`),
  hostileText.map((t) => `\`\`\`${t}\ncode\n\`\`\``),
  fc
    .tuple(attributeText, attributeText)
    .map(([cls, id]) => `:::box{x=1 y=2 w=300 .${cls} #${id}}\nbody\n:::`),
  hostileText.map((t) => `:::box{x=1 y=2 w=300 title="${t}"}\n${t}\n:::`),
)

describe('rendering never produces something that can run script', () => {
  it('RND-002, RND-006, RND-007: hostile Markdown, URLs, math and box attributes stay inert', () => {
    fc.assert(
      fc.property(fc.array(piece, { minLength: 1, maxLength: 6 }), (pieces) => {
        const deck = buildDeck(pieces.join('\n\n'))
        for (const slide of deck.slides) {
          const html = renderSlide(slide, { base: 'https://example.com/decks/talk.md' })
          expect(dangers(html)).toEqual([])
        }
      }),
      options,
    )
  })

  // Hundreds of generated cases: 1.8 s quiet; the limit is 4× that, times the load (`loaded`).
  it('DGM-003: a drawn diagram, whatever it holds, is inert once cleaned', {
    timeout: loaded(7200),
  }, () => {
    const part = fc.constantFrom(
      '<path d="M0 0L9 9" marker-end="url(#arrow)" style="stroke: rgb(1, 2, 3)"/>',
      '<text x="1">label</text>',
      '<script>alert(1)</script>',
      '<style>* { display: none }</style>',
      '<g onclick="alert(1)"><rect width="5" height="5"/></g>',
      '<a href="javascript:alert(1)"><text>x</text></a>',
      '<a xlink:href=" \u0001javascript:x"><text>y</text></a>',
      '<image href="https://example.com/track.png"/>',
      '<use href="https://example.com/sprite.svg#a"/>',
      '<foreignObject><iframe src="https://example.com"></iframe></foreignObject>',
      '<rect style="fill: url(https://example.com/t)"/>',
      '<animate attributeName="href" to="javascript:alert(1)"/>',
      '<set attributeName="onmouseover" to="alert(1)"/>',
    )
    fc.assert(
      fc.property(fc.array(part, { minLength: 1, maxLength: 6 }), (parts) => {
        const svg = `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink">${parts.join('')}</svg>`
        const clean = cleanSvg(svg)
        expect(dangers(clean)).toEqual([])
        expect(clean).not.toMatch(/example\.com|<animate|<set\b/)
      }),
      options,
    )
  })

  it('RND-002: the detector itself finds what it should', () => {
    expect(
      dangers('<a href=" \u0001javascript:x">a</a><img src=x onerror=y><script></script>'),
    ).toEqual(['href=javascript:', 'onerror=', '<script>'])
  })
})
