import { readFileSync } from 'node:fs'
import { expect, it } from 'vitest'
import { codeBlock } from '../code/code'
import { highlight } from '../code/highlight'
import { komaCodeLines, SLIDE_SYNTAX_LOOKS } from './koma-code'

const SAMPLE = [
  '===',
  'theme: default',
  '===',
  '',
  '+++',
  '',
  '[box .card #lead x=10% w=40%: **Hello**]',
  '; a note to self',
].join('\n')

/** The source pane's light look of each class, read from the app's own sheets. */
function sourcePaneLooks(): Record<string, string> {
  const tokens = readFileSync(new URL('../styles/interface-tokens.css', import.meta.url), 'utf8')
  const at = tokens.indexOf(':root {')
  const light = Object.fromEntries(
    [...tokens.slice(at, tokens.indexOf('}', at)).matchAll(/(--ui-[\w-]+):\s*([^;]+);/g)].map(
      (m) => [m[1], (m[2] ?? '').trim()],
    ),
  )
  const sheet = readFileSync(new URL('./koma-syntax.css', import.meta.url), 'utf8').replace(
    /\/\*[\s\S]*?\*\//g,
    '',
  )
  const looks: Record<string, Map<string, string>> = {}
  for (const [, selectors = '', body = ''] of sheet.matchAll(/([^{}]+)\{([^}]*)\}/g)) {
    const declarations = body
      .split(';')
      .map((part) => part.trim().replace(/var\((--ui-[\w-]+)\)/, (_, name) => light[name]))
      .filter((part) => part && part !== 'font-weight: 400')
    for (const selector of selectors.split(',').map((part) => part.trim())) {
      // One class each, as the source pane's spans are given; the TeX weight rule sets only 400.
      if (!/^\.[\w-]+$/.test(selector)) continue
      const name = selector.slice(1)
      const own = looks[name] ?? new Map<string, string>()
      looks[name] = own
      for (const declaration of declarations) {
        const [property = '', value = ''] = declaration.split(':').map((part) => part.trim())
        // A slide's code faces have no 600, so the slide writes the 700 it is drawn at.
        own.set(
          property,
          `${property}:${property === 'font-weight' && value === '600' ? '700' : value}`,
        )
      }
    }
  }
  return Object.fromEntries(
    Object.entries(looks)
      .filter(([, own]) => own.size > 0)
      .map(([name, own]) => [name, [...own.values()].join(';')]),
  )
}

it('RND-005, LANG-018: a slide colours Koma with the source pane’s classes in their light colours', () => {
  expect(SLIDE_SYNTAX_LOOKS).toEqual(sourcePaneLooks())
})

it('RND-005, LANG-018: koma code on a slide asks only for weights its code faces have', () => {
  // The slide's monospace faces are 400 and 700; any other weight is said by koma check.
  const weights = Object.values(SLIDE_SYNTAX_LOOKS).flatMap((look) =>
    [...look.matchAll(/font-weight:(\d+)/g)].map((m) => m[1]),
  )
  expect(new Set(weights)).toEqual(new Set(['700']))
})

it('RND-005, LANG-018: ```koma code is coloured line by line, with no Shiki loaded', () => {
  const lines = komaCodeLines(SAMPLE)
  expect(lines).toHaveLength(SAMPLE.split('\n').length)
  // The text of each line is kept, escaped, whatever the colours.
  expect(lines.map((line) => line.replace(/<[^>]+>/g, ''))).toEqual(SAMPLE.split('\n'))
  expect(lines[0]).toBe('<span style="color:#616161;font-weight:700">===</span>')
  expect(lines[1]).toContain('<span style="color:#895307">theme</span>')
  expect(lines[6]).toContain('<span style="color:#0d6d66;font-weight:700">box</span>')
  expect(lines[6]).toContain('<span style="color:#7e22ce">.card</span>')
  expect(lines[6]).toContain('<span style="color:#7e22ce">#lead</span>')
  expect(lines[6]).toContain('<span style="color:#1d4ed8">10%</span>')
  expect(lines[7]).toContain('<span style="color:#666666">')
  // Colouring needs no grammar to load: drawn the first time, as a slide is.
  expect(highlight(SAMPLE, 'koma')).toBe(lines.join('\n'))
})

it('RND-005, LANG-018: a koma block with line options keeps its colours on each line', () => {
  const html = codeBlock('koma', 'showLineNumbers', '[box: one]\n[box: two]', '')
  expect(html).toContain('class="language-koma line-numbers"')
  expect(html.match(/color:#0d6d66;font-weight:700">box</g)).toHaveLength(2)
})

it('RND-005, LANG-018: the CSS of a koma sample’s settings is coloured by its roles', () => {
  const lines = komaCodeLines('===\ncss: |\n  page { color: red; }\n===')
  expect(lines[2]).toContain('<span style="color:#0d6d66">page</span>')
  expect(lines[2]).toContain('<span style="color:#895307">color</span>')
  expect(lines[2]?.replace(/<[^>]+>/g, '')).toBe('  page { color: red; }')
})

it('RND-005: escapes what a koma sample writes in its text', () => {
  const [line] = komaCodeLines('[box: a <b> & "c"]')
  expect(line).not.toContain('<b>')
  expect(line).toContain('&lt;b&gt; &amp;')
})
