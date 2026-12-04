import { describe, expect, it } from 'vitest'
import {
  exportFileStem,
  exportName,
  exportTitle,
  isGenericMainFile,
  parentFolderName,
  sanitizeExportStem,
} from './files'

describe('SLD-010, EXP-001: export document title and file stem role separation', () => {
  it('prioritizes deck title over file name for document metadata titles', () => {
    expect(exportTitle('Quarterly Results', 'deck.koma')).toBe('Quarterly Results')
    expect(exportTitle('Quarterly Results', 'main.koma')).toBe('Quarterly Results')
    expect(exportTitle(undefined, 'talk-v2.koma')).toBe('talk-v2')
    expect(exportTitle('   ', 'talk-v2.koma')).toBe('talk-v2')
    expect(exportName('notes.komadoc')).toBe('notes')
  })

  it('respects user-named files (talk-v2.koma, deck.koma) for export file stems', () => {
    expect(
      exportFileStem('Quarterly Results', 'talk-v2.koma', {
        location: '2026-prelim/talk-v2.koma',
      }),
    ).toBe('talk-v2')
    expect(
      exportFileStem('Quarterly Results', 'deck.koma', {
        location: '2026-prelim/deck.koma',
      }),
    ).toBe('deck')
  })

  it('uses the parent project folder name for generic main.koma, falling back to title then main', () => {
    expect(isGenericMainFile('main.koma')).toBe(true)
    expect(isGenericMainFile('main.komadoc')).toBe(true)
    expect(isGenericMainFile('deck.koma')).toBe(false)
    expect(
      exportFileStem('Quarterly Results', 'main.koma', {
        location: '2026-prelim/main.koma',
      }),
    ).toBe('2026-prelim')
    const userPath = (...segments: string[]) => ['', 'Users', 'sample', ...segments].join('/')
    expect(
      exportFileStem('Quarterly Results', 'main.koma', {
        location: userPath('projects', '2026-prelim', 'main.koma'),
      }),
    ).toBe('2026-prelim')
    // Bare main.koma or generic OS directory falls back to deck title, then `main`.
    expect(exportFileStem('Quarterly Results', 'main.koma', { location: 'main.koma' })).toBe(
      'Quarterly Results',
    )
    expect(
      exportFileStem('Quarterly Results', 'main.koma', {
        location: userPath('Desktop', 'main.koma'),
      }),
    ).toBe('Quarterly Results')
    expect(
      exportFileStem('Quarterly Results', 'main.koma', {
        location: userPath('main.koma'),
      }),
    ).toBe('Quarterly Results')
    expect(exportFileStem(undefined, 'main.koma', { location: 'main.koma' })).toBe('main')
    expect(parentFolderName(userPath('Downloads', 'main.koma'))).toBeUndefined()
    expect(parentFolderName(userPath('Documents', 'main.koma'))).toBeUndefined()
  })

  it('uses deck title then main for unsaved drafts and sanitizes forbidden characters', () => {
    expect(exportFileStem('Night Light', undefined)).toBe('Night Light')
    expect(exportFileStem(undefined, undefined)).toBe('main')
    expect(sanitizeExportStem('Q1/Q2: Review?')).toBe('Q1-Q2- Review-')
    expect(sanitizeExportStem('...hidden...')).toBe('hidden')
    expect(sanitizeExportStem('///')).toBe('')
    expect(exportFileStem('///', undefined)).toBe('main')
    expect(exportFileStem('A'.repeat(160), undefined)).toHaveLength(120)
  })
})
