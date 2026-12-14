// @vitest-environment jsdom
import { expect, it } from 'vitest'
import { buildKomaDeck } from '../core/model/deck-build'
import { renderSlide } from './slide'

// A page of Koma text with headings in the body and in a free box (LANG-011, LANG-017).
const KOMA =
  '===\ntitle: Moths\nsize: 16:9\n===\n\n+++\n[label: Moths at night]\n[title: Results]\n[subtitle: A summer of counts]\n[main:\n# Counts\nWarm lamps drew fewer moths.\n\n## By week\nEvery week agreed.\n]\n\n[box .tint x=60% y=60% w=30%:\n# Note\nThe numbers are made up.\n]\n'

function drawPage() {
  const slide = buildKomaDeck(KOMA).slides[0]
  if (!slide) throw Error('Missing page')
  document.body.innerHTML = renderSlide(slide)
  const section = document.querySelector('.slide')
  if (!section) throw Error('Missing slide')
  return section
}

it('LANG-017: the page title is h2 and local headings keep their level', () => {
  const section = drawPage()
  const headings = section.querySelectorAll('h1, h2, h3, h4, h5, h6, [role="heading"]')
  expect([...headings].map((h) => `${h.tagName.toLowerCase()} ${h.textContent}`)).toEqual([
    'h2 Results',
    'h3 Counts',
    'h4 By week',
    'h3 Note',
  ])
})

it('LANG-017: a Koma page reads in the order it is written, the section, title and subtitle first', () => {
  const section = drawPage()
  const read = [...section.querySelectorAll('h2, h3, h4, h5, h6, p')].map(
    (e) => `${e.tagName.toLowerCase()}: ${e.textContent}`,
  )
  expect(read).toEqual([
    'p: Moths at night',
    'h2: Results',
    'p: A summer of counts',
    'h3: Counts',
    'p: Warm lamps drew fewer moths.',
    'h4: By week',
    'p: Every week agreed.',
    'h3: Note',
    'p: The numbers are made up.',
  ])
  expect(section.querySelectorAll('hgroup')).toHaveLength(0)
  expect(section.querySelectorAll('.koma[data-tag="title"] > h2')).toHaveLength(1)
  expect(section.querySelectorAll('.koma[data-tag="subtitle"] > p')).toHaveLength(1)
})
