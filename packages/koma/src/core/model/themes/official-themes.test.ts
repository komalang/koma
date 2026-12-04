import { readFileSync } from 'node:fs'
import { expect, it } from 'vitest'
import { OFFICIAL_THEMES } from './official-themes'

it('THM-001: official themes ship from core, and the preset example folder carries identical copies', () => {
  for (const [name, source] of Object.entries(OFFICIAL_THEMES)) {
    const owned = readFileSync(new URL(`../../themes/${name}/theme.koma`, import.meta.url), 'utf8')
    expect(source).toBe(owned)
    // The example folder demonstrates folder themes; it must not drift from the shipped bytes.
    const example = readFileSync(
      new URL(`../../../../../../examples/presets/themes/${name}/theme.koma`, import.meta.url),
    )
    expect(example.equals(Buffer.from(owned, 'utf8'))).toBe(true)
  }
})
