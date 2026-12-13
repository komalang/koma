import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { loadSource } from './load-source.mjs'

const json = async (name) => JSON.parse(await readFile(new URL(`../${name}`, import.meta.url)))
const manifest = await json('package.json')

test('Export commands are contributed, localized and enabled only for trusted Koma files', async () => {
  const commands = manifest.contributes.commands
  assert.deepEqual(
    commands.map(({ command }) => command),
    ['koma.openPreview', 'koma.exportPdf', 'koma.exportHtml', 'koma.exportPptx'],
  )
  const english = await json('package.nls.json')
  const japanese = await json('package.nls.ja.json')
  for (const { command, title, category, enablement } of commands) {
    const key = title.slice(1, -1)
    assert.ok(english[key] && japanese[key], `${command} is localized`)
    assert.equal(category, 'Koma')
    assert.equal(enablement, 'isWorkspaceTrusted && resourceLangId == koma')
    assert.ok(manifest.activationEvents.includes(`onCommand:${command}`))
  }
  assert.deepEqual(
    ['koma.exportPdf', 'koma.exportHtml', 'koma.exportPptx'].map(
      (command) => english[commands.find((entry) => entry.command === command).title.slice(1, -1)],
    ),
    ['Export to PDF', 'Export to HTML', 'Export to PowerPoint'],
  )
})

test('The preview toolbar is quiet: icon buttons, no Sync toggle, no button borders', async () => {
  const { previewHtml, ICONS } = await loadSource('preview-html')
  const host = previewHtml({ origin: 'vscode-resource:', nonce: 'n', url: (...p) => p.join('/') })
  const css = await readFile(new URL('../src/preview.css', import.meta.url), 'utf8')
  assert.doesNotMatch(css, /--vscode-button-border/)
  assert.match(css, /height: 36px/)
  assert.match(css, /border-bottom: 1px solid var\(--vscode-panel-border/)
  assert.match(css, /background: var\(--vscode-toolbar-hoverBackground\)/)
  assert.match(css, /outline: 1px solid var\(--vscode-focusBorder\)/)
  assert.doesNotMatch(host, /aria-label="[^"]*[Ss]ync/)
  assert.doesNotMatch(host, />[‹›<>]</, 'no raw chevron characters as button labels')
  assert.equal((host.match(/role="menuitem"/g) ?? []).length, 3)
  for (const format of ['pdf', 'html', 'pptx']) assert.match(host, new RegExp(`data-format="${format}"`))
  // The Export icon is an arrow rising out of a box: its shaft heads up to the top of the box.
  assert.match(ICONS.export, /M8 10V1\.75M5\.25 4\.5 8 1\.75l2\.75 2\.75/)
  assert.match(host, /<span>Export<\/span>/)
  assert.match(host, /connect-src vscode-resource: data:;/)
  assert.doesNotMatch(host, /'unsafe-eval'|script-src[^;]*vscode-resource/)
  // Every chrome rule is scoped so exported documents never inherit it.
  for (const selector of css.replace(/\/\*[\s\S]*?\*\//g, '').match(/^[^\s@}][^{]*\{/gm))
    assert.match(selector, /\[data-koma-preview\]/, selector)
})
