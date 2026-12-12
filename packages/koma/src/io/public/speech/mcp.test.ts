import { expect, it, vi } from 'vitest'
import { buildDeck } from '../../../core/model/deck'
import type { SpeechPart } from '../../../core/notes/speech-plan'
import type { SpeechMeasurement } from './contracts'
import { measureDeckSpeech, speakPageTarget } from './mcp'

const deck = buildDeck(
  [
    '===',
    'total-duration: 0:20',
    '===',
    '---',
    'duration: 0:12',
    '---',
    '[title: Opening]',
    '"""',
    '# **Say** [this](https://example.invalid). [[point]] [[pause 0.8s]]',
    '[[',
    '  Prompt only.',
    ']]',
    '"""',
    '+++',
    '---',
    'skip: true',
    '---',
    '[title: Skipped]',
    '"""',
    'Explicitly requested.',
    '"""',
    '+++',
    '[title: Closing]',
    '"""',
    '[[',
    '  Quiet.',
    ']]',
    '"""',
  ].join('\n'),
)

function mockMeasure(scripts: SpeechPart[][]): Promise<SpeechMeasurement[]> {
  return Promise.resolve(
    scripts.map((parts) => ({
      key: 'cache',
      engine: 'voicevox',
      voice: 'A',
      seconds: parts.length ? 15 : 0,
    })),
  )
}
const measure = vi.fn(mockMeasure)

it('MCP-012 measures normalized non-skipped pages and compares explicit time plans at each rate', async () => {
  measure.mockClear()
  const result = await measureDeckSpeech(deck, 'abc', {}, measure)
  expect(measure).toHaveBeenCalledExactlyOnceWith([[{ text: 'Say this.' }], []])
  expect(result).toMatchObject({
    ok: true,
    digest: 'abc',
    engine: 'voicevox',
    voice: 'A',
    totalBudgetSec: 20,
    // The talk adds the pause as its page turns, and two seconds of the page with no speech.
    totalsBySpeed: {
      '0.85': { totalSec: 17.6 / 0.85, diffSec: 17.6 / 0.85 - 20 },
      '1.0': { totalSec: 17.6, diffSec: 17.6 - 20 },
      '1.15': { totalSec: 17.6 / 1.15, diffSec: 17.6 / 1.15 - 20 },
    },
    pages: [
      {
        page: 1,
        title: 'Opening',
        skipped: false,
        noteChars: 9,
        plannedSec: 12,
        overPlanAtDefaultSec: 3,
        measuredBySpeed: { '1.0': 15 },
      },
      { page: 3, title: 'Closing', skipped: false, noteChars: 0, measuredBySpeed: { '1.0': 0 } },
    ],
  })
  expect(JSON.stringify(result)).not.toMatch(/Say this|Prompt only|cache/)
})

it('MCP-012 honors explicit selection order, deduplicates pages and validates the request before synthesis', async () => {
  measure.mockClear()
  const selected = await measureDeckSpeech(
    deck,
    'abc',
    { pages: [2, 1, 2], speeds: [1.15] },
    measure,
  )
  expect(selected).toMatchObject({
    ok: true,
    pages: [
      { page: 2, skipped: true },
      { page: 1, skipped: false },
    ],
    totalsBySpeed: { '1.15': { totalSec: 31.5 / 1.15, diffSec: 31.5 / 1.15 - 20 } },
  })
  if (!selected.ok) throw new Error('Expected measurements')
  expect(Object.keys(selected.totalsBySpeed)).toEqual(['1.15'])
  expect(await measureDeckSpeech(deck, 'abc', { pages: [5] }, measure)).toMatchObject({
    reason: 'no-target',
  })
  expect(await measureDeckSpeech(deck, 'abc', { speeds: [99] }, measure)).toMatchObject({
    reason: 'no-target',
  })
  expect(
    await measureDeckSpeech(deck, 'abc', { pages: Array.from({ length: 513 }, () => 1) }, measure),
  ).toMatchObject({ reason: 'limit' })
  expect(measure).toHaveBeenCalledTimes(1)
})

it('MCP-012 reports mixed actual providers and normalizes errors without backend details', async () => {
  const provider = vi.fn<Parameters<typeof measureDeckSpeech>[3]>().mockResolvedValue([
    { seconds: 1, key: 'a', engine: 'openai', voice: 'Laboratory' },
    { seconds: 2, key: 'b', engine: 'system', voice: 'Default' },
  ])
  await expect(measureDeckSpeech(deck, 'abc', { pages: [1, 2] }, provider)).resolves.toMatchObject({
    engine: 'mixed',
    voice: 'mixed',
  })
  provider.mockRejectedValue({ code: 'limit', detail: 'PRIVATE' })
  const result = await measureDeckSpeech(deck, 'abc', {}, provider)
  expect(result).toMatchObject({ ok: false, reason: 'limit' })
  expect(JSON.stringify(result)).not.toContain('PRIVATE')
})

it('MCP-012 plays the selected or current page and refuses pages with silent notes only', () => {
  expect(speakPageTarget(deck, 1, {})).toMatchObject({
    ok: true,
    state: 'playing',
    page: 1,
    speed: 1,
  })
  expect(speakPageTarget(deck, 1, { page: 2, speed: 0.85 })).toMatchObject({ page: 2, speed: 0.85 })
  expect(speakPageTarget(deck, 3, {})).toMatchObject({ ok: false, reason: 'no-target' })
  expect(speakPageTarget(deck, 1, { action: 'stop' })).toMatchObject({ ok: true, state: 'stopped' })
})
