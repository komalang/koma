import { expect, it } from 'vitest'
import { eagerlyLoaded } from './loading.test-util'

it('CLI-012: lint, format, check and parse load no drawing code and no browser', () => {
  const { files, packages } = eagerlyLoaded('src/cli/main.ts')
  expect(files).toContain('src/cli/koma.ts')
  const drawing = files.filter(
    (file) =>
      file.startsWith('src/render/') ||
      file.startsWith('src/export/') ||
      file.startsWith('src/app/') ||
      file.startsWith('src/present/') ||
      file.startsWith('src/embed/') ||
      [
        'src/cli/browser.ts',
        'src/cli/local-server.ts',
        'src/cli/package.ts',
        'src/cli/theme-snapshot.ts',
        'src/cli/theme-copy.ts',
      ].includes(file),
  )
  expect(drawing).toEqual([])
  expect(packages.filter((name) => /playwright|mathjax|pptxgenjs|mermaid/.test(name))).toEqual([])
})

it('CLI-009: the local editor is not in what koma loads', () => {
  expect(eagerlyLoaded('src/cli/main.ts').files).not.toContain('src/cli/komadocs.ts')
  expect(eagerlyLoaded('src/cli/main.ts').files).not.toContain('src/cli/local-server.ts')
})
