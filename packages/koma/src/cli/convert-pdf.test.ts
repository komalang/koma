import { expect, it, vi } from 'vitest'
import type { ExportJob, ExportResult } from './browser'
import type { Env } from './commands/common'
import { pdfOf } from './commands/convert'

function env(result: ExportResult) {
  const said: string[] = []
  const exportDeck = vi.fn(async (_job: ExportJob) => result)
  const value: Env = {
    read: () => {
      throw new Error('The page brings the source; nothing is read')
    },
    exists: () => false,
    write: () => {
      throw new Error('Nothing is written')
    },
    stdout: () => {},
    stderr: (text) => void said.push(text),
    makeFolder: () => {},
    exportDeck,
  }
  return { value, said, exportDeck }
}

const pdf = new TextEncoder().encode('%PDF-1.7\n')

it('EXP-001, NAT-002: the desktop PDF is drawn as convert draws it, from the source given', async () => {
  const { value, exportDeck } = env({ bytes: pdf })
  expect(await pdfOf(value, '/decks/talk.koma', '[title: Unsaved edit]\n')).toBe(pdf)
  expect(exportDeck).toHaveBeenCalledWith({
    file: '/decks/talk.koma',
    text: '[title: Unsaved edit]\n',
    to: 'pdf',
  })
})

it('EXP-001, NAT-002: the desktop PDF is refused where convert writes nothing', async () => {
  const broken = env({ bytes: pdf })
  await expect(
    pdfOf(
      broken.value,
      '/decks/talk.koma',
      '[title: A]\n\n+++\n\n---\nlayout: [x\n---\n\n[title: B]\n',
    ),
  ).rejects.toMatchObject({ reason: 'incomplete' })
  expect(broken.exportDeck).not.toHaveBeenCalled()
  expect(broken.said.join('')).toMatch(/talk\.koma:\d+: error: bad-yaml/)
  await expect(
    pdfOf(broken.value, '/decks/talk.koma', '===\ntheme: nosuch\n===\n\n[title: A]\n'),
  ).rejects.toMatchObject({ reason: 'no-theme' })
  const missing = env({
    problems: [{ page: 1, code: 'missing-picture', detail: 'figs/gone.png', line: 1 }],
  } as unknown as ExportResult)
  await expect(pdfOf(missing.value, '/decks/talk.koma', '[title: A]\n')).rejects.toMatchObject({
    reason: 'incomplete',
  })
  expect(missing.said.join('')).toContain('figs/gone.png')
})

it('EXP-001, NAT-002: why a deck was not drawn comes back with the refusal, for the app to show', async () => {
  const missing = env({
    problems: [{ page: 2, code: 'missing-picture', detail: 'figs/gone.png', line: 4 }],
  } as unknown as ExportResult)
  const refused = await pdfOf(missing.value, '/decks/talk.koma', '[title: A]\n').catch(
    (error: Error) => error,
  )
  const lines = (refused as Error).message.split('\n')
  expect(lines.at(-1)).toBe('koma export: /decks/talk.koma was not drawn whole')
  expect(lines.some((line) => line.includes('page 2') && line.includes('figs/gone.png'))).toBe(true)
  const broken = env({ bytes: pdf })
  const yaml = await pdfOf(
    broken.value,
    '/decks/talk.koma',
    '[title: A]\n\n+++\n\n---\nlayout: [x\n---\n\n[title: B]\n',
  ).catch((error: Error) => error)
  expect((yaml as Error).message).toMatch(/talk\.koma:\d+: error: bad-yaml/)
})
