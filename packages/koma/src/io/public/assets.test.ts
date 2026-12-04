import { describe, expect, it } from 'vitest'
import {
  type AssetFolder,
  assetName,
  numberedResourceName,
  resourceName,
  saveAsset,
} from './assets'

/** A folder in memory with just what saving an asset uses. */
function memoryFolder(files: Record<string, string> = {}) {
  const store = new Map(Object.entries(files))
  const folder = (prefix: string): AssetFolder => ({
    async *entries() {
      for (const path of store.keys()) {
        if (!path.startsWith(prefix)) continue
        const name = path.slice(prefix.length)
        if (name && !name.includes('/')) yield [name, {}]
      }
    },
    getDirectoryHandle: async (name) => folder(`${prefix}${name}/`),
    getFileHandle: async (name, options) => {
      const path = `${prefix}${name}`
      if (!store.has(path) && !options?.create) {
        throw new DOMException('missing', 'NotFoundError')
      }
      if (!store.has(path)) store.set(path, '')
      return {
        getFile: async () => new File([store.get(path) ?? ''], name),
        createWritable: async () => {
          let pending = ''
          return {
            write: async (data: Blob) => {
              pending = await data.text()
            },
            close: async () => {
              store.set(path, pending)
            },
          }
        },
      }
    },
  })
  return { root: folder(''), store }
}

describe('assets', () => {
  it('AST-004: a name keeps what it was called, with only characters a path cannot hold changed', () => {
    expect(assetName('plot.png')).toBe('plot.png')
    expect(assetName('Result: final?.PNG')).toBe('Result- final-.PNG')
    expect(assetName('../../etc/passwd.png')).toBe('passwd.png')
    expect(assetName('  .hidden.png')).toBe('hidden.png')
    expect(assetName('')).toBe('image')
  })

  it('AST-004: the same file is reused, a different one gets a number, and nothing is overwritten', async () => {
    const { root, store } = memoryFolder({ 'assets/plot.png': 'old' })
    expect(await saveAsset(root, new File(['old'], 'plot.png'))).toBe('assets/plot.png')
    expect(await saveAsset(root, new File(['new'], 'plot.png'))).toBe('assets/plot-2.png')
    expect(await saveAsset(root, new File(['newer'], 'plot.png'))).toBe('assets/plot-3.png')
    expect(await saveAsset(root, new File(['new'], 'plot.png'))).toBe('assets/plot-2.png')
    expect(store.get('assets/plot.png')).toBe('old')
    expect(store.get('assets/plot-2.png')).toBe('new')
  })
})

it('makes portable resource names and consistent collision suffixes', () => {
  expect(resourceName('A#100%.csv')).toBe('A-100-.csv')
  expect(resourceName('CON.png')).toBe('_CON.png')
  expect(resourceName('測定. ')).toBe('測定')
  expect(resourceName('e\u0301.png')).toBe('é.png')
  expect(numberedResourceName('figure.png', 2)).toBe('figure-2.png')
  expect(numberedResourceName('data', 3)).toBe('data-3')
})

it('reuses equal bytes and numbers unequal bytes across case and Unicode variants', async () => {
  const { root, store } = memoryFolder({ 'assets/É.csv': 'name\nA\n' })
  expect(await saveAsset(root, new File(['name\nA\n'], 'e\u0301.csv'))).toBe('assets/É.csv')
  expect(await saveAsset(root, new File(['name\nB\n'], 'é.csv'))).toBe('assets/é-2.csv')
  expect(store.get('assets/É.csv')).toBe('name\nA\n')
})
