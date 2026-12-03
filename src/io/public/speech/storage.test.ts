import { mkdir, mkdtemp, readdir, rm, utimes, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, expect, it } from 'vitest'
import { clearSpeechCache, speechCacheSize, trimSpeechCache } from './storage'

const roots: string[] = []
afterEach(async () => {
  for (const root of roots.splice(0)) await rm(root, { recursive: true, force: true })
})

async function cacheFolder() {
  const root = await mkdtemp(join(tmpdir(), 'koma-test-speech-cache-'))
  roots.push(root)
  return root
}

/** Write a file of `size` bytes last used `age` seconds ago. */
async function file(folder: string, name: string, size: number, age: number) {
  await mkdir(folder, { recursive: true })
  const path = join(folder, name)
  await writeFile(path, Buffer.alloc(size))
  const when = new Date(Date.now() - age * 1000)
  await utimes(path, when, when)
  return path
}

const names = async (folder: string) => (await readdir(folder)).sort()

it('PRS-011: an empty or missing cache has no size and nothing to trim or clear', async () => {
  const cache = join(await cacheFolder(), 'speech-v1')
  expect(await speechCacheSize(cache)).toBe(0)
  expect(await trimSpeechCache(cache, 10)).toBe(0)
  expect(await clearSpeechCache(cache)).toBe(0)
})

it('PRS-011: over the limit the least recently used WAVs go until 80% of the limit', async () => {
  const cache = await cacheFolder()
  const voice = join(cache, 'system')
  await file(voice, 'a.wav', 300, 400)
  await file(voice, 'b.wav', 300, 300)
  await file(join(cache, 'server'), 'c.wav', 300, 200)
  await file(voice, 'd.wav', 300, 100)
  expect(await trimSpeechCache(cache, 1200)).toBe(1200)
  expect(await names(voice)).toEqual(['a.wav', 'b.wav', 'd.wav'])
  // 1200 bytes over a 1000-byte limit go down to 800 at most: the two oldest go.
  expect(await trimSpeechCache(cache, 1000)).toBe(600)
  expect(await names(voice)).toEqual(['d.wav'])
  expect(await names(join(cache, 'server'))).toEqual(['c.wav'])
})

it('PRS-011: writes in progress, settings and other files stay; broken and stale files go', async () => {
  const cache = await cacheFolder()
  const voice = join(cache, 'system')
  await file(voice, '.writing.tmp', 500, 10)
  await file(voice, '.abandoned.tmp', 500, 2 * 60 * 60)
  await file(voice, 'broken.wav', 500, 600)
  await file(voice, 'recent.wav', 500, 1)
  await file(cache, 'speech.json', 50, 3600)
  await file(cache, 'notes.txt', 50, 3600)
  expect(await speechCacheSize(cache)).toBe(2000)
  expect(await trimSpeechCache(cache, 1250)).toBe(1000)
  expect(await names(voice)).toEqual(['.writing.tmp', 'recent.wav'])
  expect(await names(cache)).toEqual(['notes.txt', 'speech.json', 'system'])
})

it('SET-006: clearing removes every cached WAV but keeps settings and writes in progress', async () => {
  const cache = await cacheFolder()
  await file(join(cache, 'system'), 'a.wav', 400, 1)
  await file(join(cache, 'server'), 'b.wav', 400, 1)
  await file(join(cache, 'system'), '.writing.tmp', 100, 1)
  await file(cache, 'speech.json', 50, 1)
  expect(await speechCacheSize(cache)).toBe(900)
  expect(await clearSpeechCache(cache)).toBe(100)
  expect(await names(join(cache, 'system'))).toEqual(['.writing.tmp'])
  expect(await names(join(cache, 'server'))).toEqual([])
  expect(await names(cache)).toContain('speech.json')
})
