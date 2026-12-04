// @vitest-environment jsdom

import { JSDOM } from 'jsdom'
import { expect, it } from 'vitest'
import {
  SHIPPED_TEXT_FONT_ROLES,
  TEXT_FONT_FAMILIES,
  unshippedTextFont,
} from '../core/model/text-font-roles'
import { missingFontDetail, missingFontsIn, textFontRules, textFontsIn } from './text/text-fonts'

/**
 * A page whose canvas measures text as if the computer had only `installed` (and the generic
 * families): a family it has changes the width, any other leaves the fallback's width.
 */
function page(html: string, installed: string[], roles?: readonly string[]) {
  const dom = new JSDOM(`<!doctype html><html><head></head><body>${html}</body></html>`, {
    url: 'https://example.com/app/',
  })
  const win = dom.window as unknown as Window & { KOMA_TEXT_FONT_ROLES?: readonly string[] }
  if (roles) win.KOMA_TEXT_FONT_ROLES = roles
  const doc = win.document
  Object.defineProperty(doc, 'fonts', {
    value: Object.assign([], { load: async () => [], ready: Promise.resolve() }),
  })
  const known = new Set(installed.map((family) => family.toLowerCase()))
  ;(dom.window.HTMLCanvasElement.prototype as { getContext: unknown }).getContext = () => {
    let font = ''
    return {
      set font(value: string) {
        font = value
      },
      get font() {
        return font
      },
      measureText: () => {
        const first = /"((?:[^"\\]|\\.)*)"/.exec(font)?.[1]
        const base = font.includes('monospace') ? 100 : font.includes('sans-serif') ? 90 : 80
        return { width: first && known.has(first.toLowerCase()) ? base + 7 : base }
      },
    }
  }
  return doc.body
}

it('THM-013: a named font the computer does not have is reported, with what is used instead', async () => {
  const root = page(
    '<p style="font-family:&quot;Nonexistent Font&quot;, &quot;DejaVu Sans&quot;, sans-serif">A</p>' +
      '<p style="font-family:&quot;Gone Too&quot;">B</p>',
    ['DejaVu Sans'],
  )
  expect(await missingFontsIn(root)).toEqual([
    { family: 'Nonexistent Font', instead: 'DejaVu Sans' },
    { family: 'Gone Too' },
  ])
  expect(missingFontDetail({ family: 'Nonexistent Font', instead: 'DejaVu Sans' })).toBe(
    '"Nonexistent Font" is not installed on this computer; "DejaVu Sans" is used instead',
  )
  expect(missingFontDetail({ family: 'Gone Too' })).toContain('a fallback font')
})

it('THM-013: installed fonts, generic families and fallbacks after the first are never reported', async () => {
  const root = page(
    '<p style="font-family:&quot;DejaVu Sans&quot;, &quot;Not Here&quot;, serif">A</p>' +
      '<p style="font-family:sans-serif">B</p><p style="font-family:system-ui, &quot;Absent&quot;">C</p>' +
      '<p style="font-family:&quot;Absent&quot;"></p>' +
      '<svg><text style="font-family:&quot;Absent&quot;">D</text></svg>',
    ['DejaVu Sans'],
  )
  expect(await missingFontsIn(root)).toEqual([])
})

it('THM-013: each missing family is reported once however often the text asks for it', async () => {
  const root = page(
    '<p style="font-family:&quot;Absent&quot;">A</p><p style="font-family:absent">B</p>',
    [],
  )
  expect((await missingFontsIn(root)).map((font) => font.family)).toEqual(['Absent'])
})

it('THM-013: koma carries the sans and mono faces only, and does not require the others', () => {
  expect(SHIPPED_TEXT_FONT_ROLES).toEqual(['sans', 'mono'])
  expect(unshippedTextFont('/fonts/cjk/serif-400.woff2')).toBe(true)
  expect(unshippedTextFont('/fonts/cjk/serif-700.woff2')).toBe(true)
  expect(unshippedTextFont('/fonts/cjk/sans-400.woff2')).toBe(false)
  expect(unshippedTextFont('/fonts/cjk/mono-700.woff2')).toBe(false)
  expect(unshippedTextFont('/assets/serif-400.woff2')).toBe(false)
  const serif = `<p style="font-family:&quot;${TEXT_FONT_FAMILIES.serif}&quot;">A</p>`
  const cli = page(serif, [], SHIPPED_TEXT_FONT_ROLES)
  // The command installs no serif face and so does not wait for one to load.
  expect(textFontRules(cli.ownerDocument).map((rule) => rule.font)).toEqual([
    'sans-400',
    'sans-500',
    'sans-700',
    'mono-400',
    'mono-700',
  ])
  expect([...textFontsIn(cli)]).toEqual([])
  // The app carries every face, the serif one included.
  const app = page(serif, [])
  expect(textFontRules(app.ownerDocument).map((rule) => rule.font)).toContain('serif-400')
  expect([...textFontsIn(app)]).toEqual(['serif-400'])
})
