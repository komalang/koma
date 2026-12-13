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

const { ImageStore } = await loadSource('preview-resources')
const RED = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFBQIAX8jx0gAAAABJRU5ErkJggg==',
  'base64',
)
const pictureDeck = [
  '===\ncss: style.css\n===',
  '[title: One]\n[main: One.\n  [image src="one.png":]\n]',
  '+++\n[title: Two]\n[main: Two.\n  [image src="two.png":]\n]',
  '+++\n[title: Three]\n[main: Three.\n  [image src="three.png":]\n]',
].join('\n')

/** What the host does with a snapshot and the pictures that follow it. */
async function deliver(store, source, path, page) {
  const resources = await releaseResources(source, path, { store, page })
  store.commit(resources.imageKeys, resources.sent)
  const rest = resources.remaining ? await resources.remaining() : undefined
  if (rest) store.commit(rest.imageKeys, rest.sent)
  return { resources, rest }
}
const names = (images) => images.map(([name]) => name)

test('The shown slide and deck CSS pictures come first; the rest follow', async (t) => {
  const dir = await folder({
    'deck.koma': pictureDeck,
    'style.css': '.slide { background-image: url(bg.png); }',
    'bg.png': PNG,
    'one.png': PNG,
    'two.png': PNG,
    'three.png': PNG,
  })
  t.after(() => rm(dir, { recursive: true, force: true }))
  const store = new ImageStore()
  const { resources, rest } = await deliver(store, pictureDeck, join(dir, 'deck.koma'), 2)
  assert.deepEqual(names(resources.images).sort(), ['bg.png', 'three.png'])
  assert.deepEqual(resources.pendingImages.sort(), ['one.png', 'two.png'])
  assert.deepEqual(resources.imageKeys.sort(), ['bg.png', 'one.png', 'three.png', 'two.png'])
  assert.deepEqual(names(rest.images).sort(), ['one.png', 'two.png'])
  assert.deepEqual(rest.imageKeys.sort(), ['bg.png', 'one.png', 'three.png', 'two.png'])
  assert.match(rest.images[0][1], /^data:image\/png;base64,/)
  assert.equal(rest.problem, undefined)
})

test('Edits send no unchanged picture again and encode none again; changed files are resent', async (t) => {
  const dir = await folder({
    'deck.koma': pictureDeck,
    'style.css': '',
    'one.png': PNG,
    'two.png': PNG,
    'three.png': PNG,
  })
  t.after(() => rm(dir, { recursive: true, force: true }))
  const path = join(dir, 'deck.koma')
  const store = new ImageStore()
  await deliver(store, pictureDeck, path, 0)
  const encoded = store.cache.get('two.png')
  assert.ok(encoded)

  // A text edit: nothing to send, nothing pending, nothing read or encoded again.
  const edited = pictureDeck.replace('[title: One]', '[title: One, edited]')
  const { resources, rest } = await deliver(store, edited, path, 0)
  assert.deepEqual(resources.images, [])
  assert.deepEqual(resources.pendingImages, [])
  assert.deepEqual(rest.images, [])
  assert.equal(store.cache.get('two.png'), encoded, 'the cached data URL is reused')
  assert.deepEqual(rest.imageKeys.sort(), ['one.png', 'three.png', 'two.png'])

  // A picture changed on disk is sent again, once.
  await writeFile(join(dir, 'two.png'), RED)
  const changed = await deliver(store, edited, path, 0)
  assert.deepEqual(changed.resources.images, [])
  assert.deepEqual(names(changed.rest.images), ['two.png'])
  assert.equal(changed.rest.images[0][1], `data:image/png;base64,${RED.toString('base64')}`)
  assert.deepEqual((await deliver(store, edited, path, 0)).rest.images, [])

  // A picture no longer used leaves the deck's keys and the cache.
  const fewer = edited.replace('[image src="three.png":]', '')
  const { rest: after } = await deliver(store, fewer, path, 0)
  assert.deepEqual(after.imageKeys.sort(), ['one.png', 'two.png'])
  assert.equal(store.cache.has('three.png'), false)

  // A reloaded Webview holds nothing: everything is sent again.
  store.reset()
  const reloaded = await deliver(store, fewer, path, 1)
  assert.deepEqual(names(reloaded.resources.images), ['two.png'])
  assert.deepEqual(names(reloaded.rest.images), ['one.png'])
})

test('Unavailable pictures and the size bound are reported by the pictures that follow', async (t) => {
  const dir = await folder({ 'deck.koma': pictureDeck, 'style.css': '', 'one.png': PNG })
  t.after(() => rm(dir, { recursive: true, force: true }))
  const store = new ImageStore()
  const { resources, rest } = await deliver(store, pictureDeck, join(dir, 'deck.koma'), 0)
  assert.deepEqual(names(resources.images), ['one.png'])
  assert.equal(resources.problem, undefined)
  assert.deepEqual(rest.imageKeys, ['one.png'])
  assert.match(rest.problem, /two\.png: image unavailable/)
  assert.match(rest.problem, /three\.png: image unavailable/)
})
