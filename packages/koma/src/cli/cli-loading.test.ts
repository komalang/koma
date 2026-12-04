import { expect, it } from 'vitest'
import { eagerlyLoaded } from './loading.test-util'

it('CLI-012: lint, format, check and parse load no drawing code and no browser', () => {
  const { files, packages } = eagerlyLoaded('packages/koma/src/cli/main.ts')
  expect(files).toContain('packages/koma/src/cli/koma.ts')
  const drawing = files.filter(
    (file) =>
      file.startsWith('packages/koma/src/render/') ||
      file.startsWith('packages/koma/src/export/') ||
      file.startsWith('src/app/') ||
      file.startsWith('src/present/') ||
      file.startsWith('packages/koma/src/embed/') ||
      [
        'packages/koma/src/cli/browser.ts',
        'src/cli/local-server.ts',
        'packages/koma/src/cli/package.ts',
        'packages/koma/src/cli/theme-snapshot.ts',
        'packages/koma/src/cli/theme-copy.ts',
      ].includes(file),
  )
  expect(drawing).toEqual([])
  expect(packages.filter((name) => /playwright|mathjax|pptxgenjs|mermaid/.test(name))).toEqual([])
})

it('CLI-009: the local editor is not in what koma loads', () => {
  expect(eagerlyLoaded('packages/koma/src/cli/main.ts').files).not.toContain('src/cli/komadocs.ts')
  expect(eagerlyLoaded('packages/koma/src/cli/main.ts').files).not.toContain(
    'src/cli/local-server.ts',
  )
})
