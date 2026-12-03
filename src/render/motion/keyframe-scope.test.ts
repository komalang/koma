import { expect, it } from 'vitest'
import { scopeKeyframes } from './keyframe-scope'

it('scopes definitions and references across theme, document and page sheets', () => {
  const sheets = [
    '@keyframes pulse {from{opacity:.2}to{opacity:.8}}',
    'title{animation:pulse 1s ease}',
    '.note{animation-name:pulse}',
  ]
  const a = scopeKeyframes(sheets, 'a')
  const b = scopeKeyframes(sheets, 'b')
  expect(a.problems).toEqual([])
  expect(b.problems).toEqual([])
  for (const css of a.css) expect(css).toContain('koma-a-70-75-6c-73-65')
  for (const css of b.css) expect(css).toContain('koma-b-70-75-6c-73-65')
  expect(a.css).not.toEqual(b.css)
})

it('does not silently mishandle dynamic animation names', () => {
  const read = scopeKeyframes(
    ['@keyframes pulse{to{opacity:1}} title{animation:var(--motion)}'],
    'a',
  )
  expect(read.css).toEqual([])
  expect(read.problems).toContain('Dynamic animation names need a shared resolver')
  const attribute = scopeKeyframes(
    ['@keyframes pulse{to{opacity:1}} title{animation-name:attr(data-motion)}'],
    'a',
  )
  expect(attribute.problems).toContain('Dynamic animation names need a shared resolver')
  const escaped = scopeKeyframes(
    [String.raw`@keyframes pulse{to{opacity:1}} title{animation:v\61 r(--motion,pulse 1s)}`],
    'a',
  )
  expect(escaped.problems).toContain('Dynamic animation names need a shared resolver')
  const quoted = scopeKeyframes(
    ['@keyframes pulse{to{opacity:1}} title{animation-name:"pulse"}'],
    'a',
  )
  expect(quoted.problems).toContain(
    'String animation names are not supported by the scoped resolver yet',
  )
})

it('scopes escaped CSS at-rule and property identifiers rather than bypassing the resolver', () => {
  const result = scopeKeyframes(
    [String.raw`@\6b eyframes pulse{to{opacity:1}} title{\61 nimation:pulse 1s}`],
    'a',
  )
  expect(result.problems).toEqual([])
  expect(result.css[0]).toContain('koma-a-70-75-6c-73-65')
  expect(result.css[0]?.match(/koma-a-70-75-6c-73-65/g)).toHaveLength(2)
})

it('does not rewrite timing-function arguments or ambiguous shorthand keywords', () => {
  const source =
    '@keyframes jump-start{to{opacity:1}} title{animation:jump-start 1s steps(2,jump-start)}'
  const result = scopeKeyframes([source], 'a')
  expect(result.problems).toEqual([])
  expect(result.css[0]).toContain('steps(2,jump-start)')
  expect(result.css[0]).toContain('animation:koma-a-6a-75-6d-70-2d-73-74-61-72-74')
  expect(
    scopeKeyframes(['@keyframes linear{to{opacity:1}} title{animation:linear 1s}'], 'a').problems,
  ).toContain('Ambiguous animation shorthand: linear')
})
