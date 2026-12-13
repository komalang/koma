import assert from 'node:assert/strict'
import test from 'node:test'
import { loadSource } from './load-source.mjs'

const { webviewMessage, hostMessage, drawingFor } = await loadSource('preview-protocol')
const { keyCommand, parseJump, zoomLabel, zoomStep } = await loadSource('preview-controls')

test('The host accepts only well-formed toolbar and export messages', () => {
  assert.deepEqual(webviewMessage({ kind: 'ready', extra: 1 }), { kind: 'ready' })
  for (const format of ['pdf', 'html', 'pptx'])
    assert.deepEqual(webviewMessage({ kind: 'export', format }), { kind: 'export', format })
  assert.equal(webviewMessage({ kind: 'export', format: 'docx' }), undefined)
  assert.equal(webviewMessage({ kind: 'sync' }), undefined)
  assert.equal(webviewMessage(null), undefined)
  assert.deepEqual(webviewMessage({ kind: 'exported', id: 3, data: 'x', encoding: 'base64' }), {
    kind: 'exported',
    id: 3,
    data: 'x',
    encoding: 'base64',
  })
  assert.equal(webviewMessage({ kind: 'exported', id: 0, data: 'x', encoding: 'utf8' }), undefined)
  assert.equal(webviewMessage({ kind: 'exported', id: 1, data: 'x', encoding: 'hex' }), undefined)
  assert.deepEqual(webviewMessage({ kind: 'export-failed', id: 2 }), {
    kind: 'export-failed',
    id: 2,
    message: 'Export failed.',
  })
})

test('The Webview accepts snapshots, reveals and export requests from the host', () => {
  assert.deepEqual(hostMessage({ kind: 'reveal', page: 4 }), { kind: 'reveal', page: 4 })
  assert.equal(hostMessage({ kind: 'reveal', page: -1 }), undefined)
  assert.deepEqual(hostMessage({ kind: 'draw-export', id: 1, drawing: 'print-html' }), {
    kind: 'draw-export',
    id: 1,
    drawing: 'print-html',
  })
  assert.equal(hostMessage({ kind: 'draw-export', id: 1, drawing: 'pdf' }), undefined)
  assert.ok(hostMessage({ kind: 'snapshot', revision: 1, text: '', images: [] }))
  assert.equal(hostMessage({ kind: 'snapshot', revision: 1, text: 2, images: [] }), undefined)
  assert.deepEqual(['pdf', 'html', 'pptx'].map(drawingFor), ['print-html', 'html', 'pptx'])
})

test('Zoom steps between 50% and 200%, with Fit as 100%', () => {
  assert.equal(zoomStep('fit', 1), 1.1)
  assert.equal(zoomStep('fit', -1), 0.9)
  assert.equal(zoomStep(2, 1), 2)
  assert.equal(zoomStep(0.5, -1), 0.5)
  assert.equal(zoomStep(1.3, -1), 1.25)
  assert.equal(zoomLabel('fit'), 'Fit')
  assert.equal(zoomLabel(1.25), '125%')
  assert.equal(zoomLabel(0.67), '67%')
})

test('A typed page number jumps within the deck', () => {
  assert.equal(parseJump('12', 49), 11)
  assert.equal(parseJump(' 3 ', 49), 2)
  assert.equal(parseJump('99', 49), 48)
  assert.equal(parseJump('0', 49), 0)
  assert.equal(parseJump('abc', 49), undefined)
  assert.equal(parseJump('', 49), undefined)
  assert.equal(parseJump('2', 0), undefined)
})

test('Keyboard shortcuts navigate and zoom, Cmd on macOS and Ctrl elsewhere', () => {
  const key = (key, mods = {}) => ({
    key,
    metaKey: false,
    ctrlKey: false,
    altKey: false,
    shiftKey: false,
    ...mods,
  })
  for (const [name, command] of [
    ['ArrowLeft', 'previous'],
    ['PageUp', 'previous'],
    ['ArrowRight', 'next'],
    ['PageDown', 'next'],
    ['Home', 'first'],
    ['End', 'last'],
  ])
    assert.equal(keyCommand(key(name), true), command)
  assert.equal(keyCommand(key('=', { metaKey: true }), true), 'zoom-in')
  assert.equal(keyCommand(key('+', { metaKey: true, shiftKey: true }), true), 'zoom-in')
  assert.equal(keyCommand(key('-', { metaKey: true }), true), 'zoom-out')
  assert.equal(keyCommand(key('0', { metaKey: true }), true), 'zoom-reset')
  assert.equal(keyCommand(key('=', { ctrlKey: true }), false), 'zoom-in')
  assert.equal(keyCommand(key('=', { ctrlKey: true }), true), undefined)
  assert.equal(keyCommand(key('ArrowLeft', { metaKey: true }), true), undefined)
  assert.equal(keyCommand(key('a'), true), undefined)
})

test('Picture deltas, the pictures that follow and the shown page are checked on arrival', () => {
  assert.ok(
    hostMessage({
      kind: 'snapshot',
      revision: 2,
      text: '',
      images: [['a.png', 'data:']],
      imageKeys: ['a.png', 'b.png'],
      pendingImages: ['b.png'],
    }),
  )
  assert.equal(hostMessage({ kind: 'snapshot', revision: 2, text: '', images: [['a.png']] }), undefined)
  assert.equal(hostMessage({ kind: 'snapshot', revision: 2, text: '', images: [], imageKeys: [1] }), undefined)
  assert.ok(hostMessage({ kind: 'images', revision: 2, images: [['b.png', 'data:']], imageKeys: ['b.png'] }))
  assert.equal(hostMessage({ kind: 'images', revision: 2, images: [] }), undefined)
  assert.equal(hostMessage({ kind: 'images', revision: 2, images: [], imageKeys: [], problem: 3 }), undefined)
  assert.deepEqual(webviewMessage({ kind: 'page', page: 3 }), { kind: 'page', page: 3 })
  assert.equal(webviewMessage({ kind: 'page', page: -1 }), undefined)
})
