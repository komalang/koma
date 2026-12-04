import JSZip from 'jszip'
import { expect, it } from 'vitest'
import { buildDeck } from '../../core/model/deck'
import { buildPptx } from './pptx'
import { pptxNotes } from './pptx-notes'

it('EXP-002, LANG-004: PowerPoint notes keep directions and unspoken blocks as quiet runs', async () => {
  const source = [
    '[title: Slide]',
    '',
    '"""',
    'Read [[point at the figure]] then ask. [[look here about 10s]] [[0.8s]]',
    '[[',
    '  Questions:',
    '  - One & two < three.',
    ']]',
    'Close.',
    '"""',
  ].join('\n')
  const page = buildDeck(source).slides[0]
  if (!page) throw Error('missing page')
  const noteRuns = pptxNotes(page)
  expect(noteRuns.filter(({ quiet }) => quiet).map(({ text }) => text)).toEqual([
    '[point at the figure]',
    '[look here about 10s]',
    '[0.8s]',
    'Questions:\n- One & two < three.',
  ])
  const notes = noteRuns.map(({ text }) => text).join('')
  const file = await buildPptx([{ frames: [], images: [], notes, noteRuns }], {
    width: 1280,
    height: 720,
  })
  const zip = await JSZip.loadAsync(await file.arrayBuffer())
  const xml = await zip.file('ppt/notesSlides/notesSlide1.xml')?.async('string')
  expect(xml).toContain('xml:space="preserve">[point at the figure]</a:t>')
  expect(xml).toContain('xml:space="preserve">[look here about 10s]</a:t>')
  expect(xml).toContain('One &amp; two &lt; three.')
  expect(xml).toContain('Close.')
  expect(xml?.match(/<a:rPr lang="en-US" i="1">/g)).toHaveLength(4)
  expect(xml).not.toMatch(/\[\[|\]\]/)
})
