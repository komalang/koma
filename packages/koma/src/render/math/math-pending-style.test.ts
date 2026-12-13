import { readFileSync } from 'node:fs'
import { expect, it } from 'vitest'

it('RND-003: pending TeX keeps its box with no visible ink while failed TeX stays visible', () => {
  const css = readFileSync(
    new URL('../styles/slide-typography.css', import.meta.url),
    'utf8',
  ).replace(/\/\*[\s\S]*?\*\//g, '')
  const rule = (selector: string) =>
    [...css.matchAll(/([^{}]+)\{([^}]*)\}/g)]
      .filter(([, head]) => head?.split(',').some((part) => part.trim() === selector))
      .map(([, , body]) => body)
      .join(';')
  const pending = rule('.math-render[data-math-status="pending"]')
  expect(pending).toMatch(/color:\s*transparent/)
  expect(pending).toMatch(/user-select:\s*none/)
  expect(pending).not.toMatch(/display:\s*none|visibility:\s*hidden/)
  const failed = rule('.math-render[data-math-status="error"]')
  expect(failed).toMatch(/color:\s*var\(--koma-error-color\)/)
  expect(failed).toMatch(/text-decoration:\s*underline wavy/)
  expect(failed).toMatch(/font-family:\s*system-ui, sans-serif/)
})
