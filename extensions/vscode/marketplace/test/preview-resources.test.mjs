import assert from 'node:assert/strict'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { loadSource } from './load-source.mjs'

const { releaseResources } = await loadSource('preview-resources')
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64',
)

async function folder(files) {
  const dir = await mkdtemp(join(tmpdir(), 'koma-css-'))
  for (const [name, content] of Object.entries(files)) await writeFile(join(dir, name), content)
  return dir
}

const deck = '===\ncss: style.css\n===\n[title: Styled]\n[main: [box.card: Body]]\n'

test('css: style sheets and the pictures they name are read for the preview', async (t) => {
  const dir = await folder({
    'deck.koma': deck,
    'style.css': '.card { background-image: url("bg.png"); color: rgb(1 2 3); }\n',
    'bg.png': PNG,
  })
  t.after(() => rm(dir, { recursive: true, force: true }))
  const resources = await releaseResources(deck, join(dir, 'deck.koma'))
  assert.deepEqual(resources.cssFiles, [
    ['style.css', '.card { background-image: url("bg.png"); color: rgb(1 2 3); }\n'],
  ])
  assert.deepEqual(
    resources.images.map(([name, url]) => [name, url.slice(0, 22)]),
    [['bg.png', 'data:image/png;base64,']],
  )
  assert.deepEqual(resources.watched.sort(), ['bg.png', 'style.css'])
  assert.equal(resources.problem, undefined)
})

test('An edited, unsaved style sheet wins over the file on disk', async (t) => {
  const dir = await folder({ 'deck.koma': deck, 'style.css': '.card { color: red; }' })
  t.after(() => rm(dir, { recursive: true, force: true }))
  const resources = await releaseResources(deck, join(dir, 'deck.koma'), {
    openText: (path) => (path === 'style.css' ? '.card { color: blue; }' : undefined),
  })
  assert.deepEqual(resources.cssFiles, [['style.css', '.card { color: blue; }']])
})

test('A missing style sheet is reported and still watched, so creating it redraws', async (t) => {
  const dir = await folder({ 'deck.koma': deck })
  t.after(() => rm(dir, { recursive: true, force: true }))
  const resources = await releaseResources(deck, join(dir, 'deck.koma'))
  assert.deepEqual(resources.cssFiles, [])
  assert.match(resources.problem, /style\.css: style sheet unavailable/)
  assert.deepEqual(resources.watched, ['style.css'])
})

test('Sheets outside the deck folder are never read', async (t) => {
  const source = '===\ncss: ../secret.css\n===\n[title: Outside]\n'
  const dir = await folder({ 'deck.koma': source })
  t.after(() => rm(dir, { recursive: true, force: true }))
  const resources = await releaseResources(source, join(dir, 'deck.koma'))
  assert.equal(resources.cssFiles, undefined)
  assert.deepEqual(resources.watched, [])
})

test('Inline image references and untitled documents keep working', async (t) => {
  const source = '[title: Picture]\n[main: A picture.\n  [image src="pic.png":]\n]\n'
  const dir = await folder({ 'deck.koma': source, 'pic.png': PNG })
  t.after(() => rm(dir, { recursive: true, force: true }))
  const resources = await releaseResources(source, join(dir, 'deck.koma'))
  assert.deepEqual(resources.images.map(([name]) => name), ['pic.png'])
  assert.equal(resources.cssFiles, undefined)
  assert.deepEqual(await releaseResources(source), { images: [], watched: [] })
})
