import { expect, it } from 'vitest'
import { documentCssImages } from './document-css-images'

it('AST-003: scans direct background URL tokens without treating comments or text as dependencies', () => {
  const css =
    '/* url(no.png) 😀 */ box{content:"url(no.png)";background:URL("./図/a\\20 b.svg") center/cover, url(a.png)}'
  const refs = documentCssImages(css)
  expect(refs.map((ref) => ref.path)).toEqual(['図/a b.svg', 'a.png'])
  expect(refs.map((ref) => css.slice(ref.from, ref.to))).toEqual([
    'URL("./図/a\\20 b.svg")',
    'url(a.png)',
  ])
})
it.each([
  'box{background:url(a.png',
  'box{background:url("a.png"',
  'box{background:url(../a.png)}',
  'box{background:url(/a.png)}',
  'box{background:url(a%20b.png)}',
  'box{background:url(a.png?v=1)}',
  'box{background:url(data:image/png;base64,AA==)}',
  'box{background:url(blob:private)}',
  'box{background:url(https://example.invalid/a.png)}',
  'box{background:var(--x,url(a.png))}',
  'box{--x:url(a.png);background:var(--x)}',
  'box{background:image-set("a.png" 1x)}',
  'box{background:u\\72l(a.png)}',
  'box{mask:url(a.svg)}',
  '@font-face{src:url(a.woff2)}',
  '@import "a.css";',
  '@keyframes a{to{opacity:.5}} box{background:url(a.png)}',
])('AST-003: refuses unsupported or ambiguous dependency %s', (source) => {
  expect(() => documentCssImages(source)).toThrow()
})
