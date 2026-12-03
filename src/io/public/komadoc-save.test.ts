import { expect, it } from 'vitest'
import { withoutFrozenTheme, withoutFrozenThemeFiles } from './frozen-theme.test-util'
import { readKomaDoc, writeKomaDoc } from './komadoc'
import { KomaDocChangedError, saveKomaDoc } from './komadoc-save'

const source = { text: '[title: Changed]', syntax: 'koma' as const }
function fileHandle(initial: Uint8Array) {
  let bytes = initial.slice(),
    writes = 0,
    aborts = 0,
    beforeRead: (() => void) | undefined
  const handle = {
    name: 'example.komadoc',
    kind: 'file',
    async getFile() {
      beforeRead?.()
      beforeRead = undefined
      return new File([new Uint8Array(bytes)], 'example.komadoc')
    },
    async createWritable() {
      let staged = new Uint8Array()
      return {
        async write(blob: Blob) {
          staged = new Uint8Array(await blob.arrayBuffer())
          writes++
        },
        async close() {
          bytes = staged
        },
        async abort() {
          aborts++
        },
      }
    },
  } as unknown as FileSystemFileHandle
  return {
    handle,
    bytes: () => bytes,
    writes: () => writes,
    aborts: () => aborts,
    replace: (next: Uint8Array) => {
      bytes = next.slice()
    },
    beforeNextRead: (fn: () => void) => {
      beforeRead = fn
    },
  }
}

it('writes and verifies a complete ZIP, keeping unknown metadata', async () => {
  const original = await writeKomaDoc({ text: '[title: Before]', syntax: 'koma' })
  const file = fileHandle(original)
  const info = (await readKomaDoc(original)).info
  info['org.example.editor'] = { version: 2, note: 'keep' }
  const saved = await saveKomaDoc(file.handle, original, source, [], info, () => true)
  expect(file.bytes()).toEqual(saved)
  const read = await readKomaDoc(saved)
  expect(withoutFrozenTheme(read.source)).toBe(source.text)
  expect(read.info['org.example.editor']).toEqual({ version: 2, note: 'keep' })
})

it('retains unreferenced owned files when saving an existing package', async () => {
  const original = await writeKomaDoc({ text: '[title: Before]', syntax: 'koma' })
  const file = fileHandle(original)
  const asset = { path: 'assets/unused.csv', bytes: new Uint8Array([1, 2]), mediaType: 'text/csv' }
  const saved = await saveKomaDoc(
    file.handle,
    original,
    { ...source, assets: [asset] },
    [],
    undefined,
    () => true,
  )
  expect(withoutFrozenThemeFiles((await readKomaDoc(saved)).assets)).toEqual([
    { path: asset.path, bytes: asset.bytes },
  ])
})

it('IO-003: refuses an external change without touching the current file', async () => {
  const original = await writeKomaDoc({ text: '[title: Before]', syntax: 'koma' })
  const newer = await writeKomaDoc({ text: '[title: External]', syntax: 'koma' })
  const file = fileHandle(original)
  file.replace(newer)
  await expect(
    saveKomaDoc(file.handle, original, source, [], undefined, () => true),
  ).rejects.toBeInstanceOf(KomaDocChangedError)
  expect(file.writes()).toBe(0)
  expect(file.bytes()).toEqual(newer)
})

it('aborts staged data if an external writer changes the file during saving', async () => {
  const original = await writeKomaDoc({ text: '[title: Before]', syntax: 'koma' })
  const newer = await writeKomaDoc({ text: '[title: External]', syntax: 'koma' })
  const file = fileHandle(original)
  let checks = 0
  await expect(
    saveKomaDoc(file.handle, original, source, [], undefined, () => {
      checks++
      if (file.writes() && checks > 2) file.replace(newer)
      return true
    }),
  ).rejects.toThrow('changed on disk')
  expect(file.aborts()).toBe(1)
  expect(file.bytes()).toEqual(newer)
})

it('never closes a stale document generation', async () => {
  const original = await writeKomaDoc({ text: '[title: Before]', syntax: 'koma' })
  const file = fileHandle(original)
  await expect(
    saveKomaDoc(file.handle, original, source, [], undefined, () => file.writes() === 0),
  ).rejects.toThrow('changed while saving')
  expect(file.aborts()).toBe(1)
  expect(file.bytes()).toEqual(original)
})

it('aborts a failed write and leaves the original package intact', async () => {
  const original = await writeKomaDoc({ text: '[title: Before]', syntax: 'koma' })
  let aborted = false
  const handle = {
    name: 'example.komadoc',
    kind: 'file',
    getFile: async () => new File([new Uint8Array(original)], 'example.komadoc'),
    createWritable: async () => ({
      write: async () => {
        throw new Error('Disk full')
      },
      close: async () => {
        throw new Error('Unexpected close')
      },
      abort: async () => {
        aborted = true
      },
    }),
  } as unknown as FileSystemFileHandle
  await expect(saveKomaDoc(handle, original, source, [], undefined, () => true)).rejects.toThrow(
    'Disk full',
  )
  expect(aborted).toBe(true)
  expect(new Uint8Array(await (await handle.getFile()).arrayBuffer())).toEqual(original)
})

it('SRC-009 IO-003: an edit during read-back cannot disown bytes already committed', async () => {
  const original = await writeKomaDoc({ text: '[title: Before]', syntax: 'koma' })
  const file = fileHandle(original)
  const before = file.bytes()
  let typed = false
  const saved = await saveKomaDoc(file.handle, original, source, [], undefined, () => {
    // The person types once the new bytes are on disk.
    if (file.bytes() !== before) typed = true
    return !typed
  })
  expect(file.bytes()).toEqual(saved)
  expect(withoutFrozenTheme((await readKomaDoc(saved)).source)).toBe(source.text)
})
