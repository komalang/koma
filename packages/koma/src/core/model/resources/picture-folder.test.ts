import { describe, expect, it } from 'vitest'
import {
  pictureFolder,
  pictureFolderOf,
  pictureReferenceFolder,
  pictureReferences,
} from './picture-folder'

describe('the folder new pictures go into (AST-001)', () => {
  it('AST-001: takes the folder holding most of the deck pictures', () => {
    expect(
      pictureFolderOf(['assets/a.png', 'figures/b.png', 'figures/c.pdf#page=2', 'figures/d.svg']),
    ).toBe('figures')
  })

  it('AST-001: a tie goes to the folder used first', () => {
    expect(
      pictureFolderOf(['figures/a.png', 'assets/b.png', 'assets/c.png', 'figures/d.png']),
    ).toBe('figures')
    expect(pictureFolderOf(['assets/b.png', 'figures/a.png'])).toBe('assets')
  })

  it('AST-001: keeps assets/ when the deck has no pictures in a folder', () => {
    expect(pictureFolderOf([])).toBe('assets')
    expect(
      pictureFolderOf([
        'plot.png',
        'https://example.test/figures/a.png',
        'data:image/png;base64,AAAA',
        '/figures/a.png',
        '../shared/figures/a.png',
      ]),
    ).toBe('assets')
  })

  it('AST-001: leaves out folders that leave the deck, hide, or name packages, even when escaped', () => {
    for (const reference of [
      '%2e%2e/a.png',
      'a/%2e%2e/%2e%2e/b.png',
      '.git/hooks/a.png',
      'figures/.hidden/a.png',
      'node_modules/x/a.png',
      'a%5cb/c.png',
      'a%00/c.png',
      'c%3a/a.png',
    ])
      expect(pictureReferenceFolder(reference), reference).toBeUndefined()
    expect(pictureFolderOf(['.git/hooks/a.png', '.git/hooks/b.png', 'figures/c.png'])).toBe(
      'figures',
    )
  })

  it('AST-001: reads nested and escaped folders as the files are kept', () => {
    expect(pictureReferenceFolder('./figures/ch2/a.png')).toBe('figures/ch2')
    expect(pictureReferenceFolder('my%20figures/a.png?v=2')).toBe('my figures')
    expect(pictureReferenceFolder('figures/a.pdf#page=3')).toBe('figures')
  })

  it('AST-001: counts figures, picture lines and PDF figures written in the deck', () => {
    const source = [
      '[title: Thesis]',
      '[figure src="figures/setup.png" alt="Setup": The setup]',
      '',
      '+++',
      '',
      '![](figures/result.svg)',
      '',
      '[figure src="assets/old.png":]',
      '',
      '[figure src="figures/scan.pdf#page=2":]',
      '',
    ].join('\n')
    expect(pictureReferences(source)).toEqual([
      'figures/setup.png',
      'figures/result.svg',
      'assets/old.png',
      'figures/scan.pdf#page=2',
    ])
    expect(pictureFolder(source)).toBe('figures')
    expect(pictureFolder('[title: Empty]\n+++\n\nNo pictures yet.\n')).toBe('assets')
  })
})
