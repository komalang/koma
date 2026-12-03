import { describe, expect, it } from 'vitest'
import { shippedThemeSource } from '../core/model/themes/official-themes'
import { type Env, run } from './koma'

/** A deck folder held in memory; lint reads only through `read` and `exists` (no browser). */
function folder(files: Record<string, string>) {
  const disk = new Map(Object.entries(files).map(([k, v]) => [k, new TextEncoder().encode(v)]))
  const out: string[] = []
  const e: Env = {
    read: (path) => {
      const bytes = disk.get(path)
      if (!bytes) throw Object.assign(new Error(`no such file: ${path}`), { code: 'ENOENT' })
      return bytes
    },
    exists: (path) => disk.has(path),
    write: () => {
      throw new Error('lint writes nothing')
    },
    stdout: (text) => void out.push(text),
    stderr: () => {},
    makeFolder: () => {},
  }
  const findings = () =>
    (JSON.parse(out.join('')).findings as { code: string; detail?: string }[]).map((f) => [
      f.code,
      f.detail,
    ])
  return { e, findings }
}

describe('CLI-003, LANG-011: lint knows text with classes', () => {
  it('the shipped .chip is known and old braces do not hide the remaining warning', async () => {
    const f = folder({
      'deck.koma': '[main:\n  [new]{.chip} {span.tag: old} {strong.x: y} [z]{.nowhere}\n]\n',
    })
    expect(await run(['lint', 'deck.koma', '--json'], f.e)).toBe(1)
    expect(f.findings()).toEqual([['unknown-class', 'nowhere']])
  })

  it('a class the deck’s CSS file or the deck-folder theme draws is known', async () => {
    const theme = (shippedThemeSource('default') ?? '').replace(
      '  .chip {',
      '  .own { color: red; }\n  .chip {',
    )
    const f = folder({
      'deck.koma':
        '===\ntheme: ./themes/own/theme.koma\ncss: styles/deck.css\n===\n[main: [a]{.own} [b]{.file}]\n',
      'themes/own/theme.koma': theme,
      'styles/deck.css': '.file { color: blue; }\n',
    })
    expect(await run(['lint', 'deck.koma', '--json'], f.e)).toBe(0)
    expect(f.findings()).toEqual([])
  })
})
