import { expect, it } from 'vitest'
import { assertPackageCssFonts } from './package-fonts'

it.each([
  '@font-face { src:url(data:font/woff2;base64,AAECAw==) }',
  '@FONT-FACE { SRC: URL(" DATA:APPLICATION/FONT-WOFF ;base64,AAECAw== ") }',
  '@f\\6f nt-face { s\\72 c: url("d\\61 ta:font/woff2;base64,AA==") }',
  '@font-face {src:url(data:application/x-font-ttf;base64,AA==)}',
  '@font-face {src:url(data:application/octet-stream;base64,AA==)}',
  '@font-face {src:url(data:;base64,AA==)}',
  '@font-face {src:url(data:image/png;base64,AA==)}',
  '@font-face {src:local("Installed")}',
  '@font-face {src:var(--unverified)}',
  '@font-face {src:url(font.bin)}',
  '.slide {--resource:url(data:application/vnd.ms-fontobject;base64,AA==)}',
  '.slide {background:image-set("data:application/font-woff;base64,AA==" 1x)}',
  '.slide {background:u\\72l("data:font/woff2;base64,AA==")}',
  '@import "data:font/woff2;base64,AA==";',
])('THM-005 SLD-014: package font admission rejects source expression %s', (css) => {
  expect(() => assertPackageCssFonts(css)).toThrow()
})

it.each([
  '.slide {background: url(data:image/png;base64,AAECAw==)}',
  '.slide {background: URL(" DATA:IMAGE/PNG;base64,AA== ")}',
  '.slide {background:image-set("data:image/png;base64,AA==" 1x)}',
  '.slide {font-family: sans-serif; color:red}',
  '/* @font-face {src:url(data:font/woff2;base64,AA==)} */ .slide {content:"data:font/woff2"}',
])('THM-005: image data and ordinary CSS are not font permission claims: %s', (css) => {
  expect(() => assertPackageCssFonts(css)).not.toThrow()
})

it('LANG-020 SLD-014: reads page page-class rules with the shared Koma CSS grammar', () => {
  expect(() =>
    assertPackageCssFonts('page.tail{background-image:url(assets/plot.svg)}'),
  ).not.toThrow()
})
