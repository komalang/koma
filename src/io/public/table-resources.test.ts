import { expect, it } from 'vitest'
import type { TableReference } from '../../core/model/resources/table-resources'
import type { AssetFolder } from './assets'
import { collectTableFiles, loadTableResources, openTableInFolder } from './table-resources'

const ref = (path: string): TableReference => ({ path, line: 1 })
const file = (data: string) => {
  const bytes = new TextEncoder().encode(data)
  return { size: bytes.length, arrayBuffer: async () => bytes.buffer }
}

it('reads only referenced files, once each, and keeps invalid or absent files explicit', async () => {
  const opened: string[] = []
  const refs: TableReference[] = [
    ref('a.csv'),
    ref('a.csv'),
    ref('missing.csv'),
    ref('../secret.csv'),
    { line: 3, error: 'unsafe path' },
  ]
  const tables = await loadTableResources(
    refs,
    async (path) => {
      opened.push(path)
      if (path === 'missing.csv') throw Error('no file')
      return file('name,value\n"A, B",3\n')
    },
    () => true,
  )
  expect(opened).toEqual(['a.csv', 'missing.csv'])
  expect(tables?.get('a.csv')).toEqual({
    headers: ['name', 'value'],
    rows: [['A, B', '3']],
    warnings: [],
  })
  expect(tables?.get('missing.csv')?.error).toBeTruthy()
})

it('discards the whole snapshot if the source changes during a read', async () => {
  let current = true
  const tables = await loadTableResources(
    [ref('a.csv'), ref('b.csv')],
    async () => ({
      size: 1,
      arrayBuffer: async () => {
        current = false
        return new ArrayBuffer(1)
      },
    }),
    () => current,
  )
  expect(tables).toBeUndefined()
})

it('rejects oversized, changed or invalid UTF-8 contents without parsing partial data', async () => {
  const tables = await loadTableResources(
    [ref('large.csv'), ref('changed.csv'), ref('utf8.csv')],
    async (path) => {
      if (path === 'large.csv')
        return {
          size: 16 * 1024 * 1024 + 1,
          arrayBuffer: async () => {
            throw Error('must not read')
          },
        }
      if (path === 'changed.csv') return { size: 1, arrayBuffer: async () => new ArrayBuffer(2) }
      return { size: 2, arrayBuffer: async () => new Uint8Array([0xc3, 0x28]).buffer }
    },
    () => true,
  )
  for (const table of tables?.values() ?? []) expect(table.error).toBeTruthy()
})

it('traverses only the approved relative file and never asks to create a path', async () => {
  const calls: string[] = []
  const leaf: AssetFolder = {
    getDirectoryHandle: async () => {
      throw Error('unexpected directory')
    },
    getFileHandle: async (name, options) => {
      calls.push(`file:${name}:${String(options?.create)}`)
      return {
        getFile: async () => new File(['A,B'], name),
        createWritable: async () => {
          throw Error('no writes')
        },
      }
    },
  }
  const root: AssetFolder = {
    getDirectoryHandle: async (name, options) => {
      calls.push(`dir:${name}:${String(options?.create)}`)
      return leaf
    },
    getFileHandle: async () => {
      throw Error('unexpected file')
    },
  }
  expect((await openTableInFolder(root, 'assets/results.csv')).size).toBe(3)
  expect(calls).toEqual(['dir:assets:undefined', 'file:results.csv:undefined'])
  await expect(openTableInFolder(root, '../secret.csv')).rejects.toThrow('Invalid CSV')
  expect(calls).toHaveLength(2)
})

it('rejects too many distinct references before opening any files', async () => {
  let calls = 0
  await expect(
    loadTableResources(
      Array.from({ length: 201 }, (_, i) => ref(`table-${i}.csv`)),
      async () => {
        calls++
        return file('')
      },
      () => true,
    ),
  ).rejects.toThrow('Too many table resources')
  expect(calls).toBe(0)
})

it('captures only referenced CSV bytes and refuses stale or invalid package inputs', async () => {
  const files = await collectTableFiles(
    [ref('a.csv'), ref('a.csv')],
    async () => file('a,b\n1,2\n'),
    () => true,
  )
  expect(files).toHaveLength(1)
  expect(new TextDecoder().decode(files[0]?.bytes)).toBe('a,b\n1,2\n')
  await expect(
    collectTableFiles(
      [ref('../secret.csv')],
      async () => file('private'),
      () => true,
    ),
  ).rejects.toThrow('invalid CSV')
  await expect(
    collectTableFiles(
      [ref('a.csv')],
      async () => file('x'),
      () => false,
    ),
  ).rejects.toThrow('changed')
})

it('selects tab-separated parsing from a referenced TSV path', async () => {
  const bytes = new TextEncoder().encode('Name\tValue\nA\t3\n')
  const tables = await loadTableResources(
    [ref('assets/data.tsv')],
    async () => ({ size: bytes.byteLength, arrayBuffer: async () => bytes.buffer }),
    () => true,
  )
  expect(tables?.get('assets/data.tsv')).toEqual({
    headers: ['Name', 'Value'],
    rows: [['A', '3']],
    warnings: [],
  })
})
