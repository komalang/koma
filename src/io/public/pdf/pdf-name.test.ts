import { expect, it } from 'vitest'
import { pdfDerivedName } from './pdf-name'

it('AST-005: uses the same content/page-bound derivative name without loading a PDF engine', async () => {
  const bytes = new TextEncoder().encode('abc'),
    pending = pdfDerivedName(bytes, 2)
  bytes.fill(0)
  expect(await pending).toBe(
    'pdf-ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad-page-2.svg',
  )
})
it('AST-005: refuses invalid pages before creating a derivative path', async () => {
  for (const page of [0, -1, 1.5, NaN, Infinity])
    await expect(pdfDerivedName(new Uint8Array([1]), page)).rejects.toThrow('page')
})
