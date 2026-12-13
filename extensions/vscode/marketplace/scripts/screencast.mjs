/**
 * Records media/preview.gif: a VS Code Dark Modern window whose editor is colored by this
 * extension's TextMate grammar and whose preview pane is the built Webview (test/webview-harness),
 * driven as in VS Code: typing redraws, moving the cursor to another slide follows it, and the
 * Export menu opens. Needs a build, Playwright Chromium from the language checkout, and ffmpeg.
 *
 *   node scripts/screencast.mjs [output.gif]
 */
import { execFileSync } from 'node:child_process'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import oniguruma from 'vscode-oniguruma'
import textmate from 'vscode-textmate'
import { DARK_MODERN, playwright, startHarness } from '../test/webview-harness.mjs'

const extension = resolve(import.meta.dirname, '..')
const output = resolve(process.argv[2] ?? join(extension, 'media/preview.gif'))
const require = createRequire(import.meta.url)

const SOURCE = `===
theme: default
size: 16:9
===
[title: Scaled Dot-Product Attention]
[subtitle: Core building block of every Transformer]
[main:
  [col:
    [box.card:
      # Formula
      $$ \\mathrm{softmax}(QK^T / \\sqrt{d_k})\\,V $$
      Dividing by $\\sqrt{d_k}$ keeps gradients stable.
    ]
  ]
  [col:
    [box.card:
      # Why plain-text slides?
      - **Git-friendly**: clean diffs and reviews
      - **LaTeX math**: inline and display
      - **Live preview**: updates as you type
    ]
  ]
]
+++
[title: Multi-Head Attention]
[main:
  [row:
    [box.tint: Project $Q$, $K$, $V$ into $h$ subspaces]
  ]
  [row:
    [box.tint: Attend in parallel, then concatenate]
  ]
]
`
const TYPED = '- **Live preview**: updates as you type'
const lines = SOURCE.split('\n')
const typedLine = lines.findIndex((line) => line.trim() === TYPED)
const indent = lines[typedLine].indexOf(TYPED)
const slideTwoLine = lines.indexOf('[title: Multi-Head Attention]')

// Dark Modern token colors for the grammar's scopes.
const COLORS = [
  ['comment', '#6a9955'],
  ['keyword.control.page', '#c586c0'],
  ['punctuation.definition.settings', '#c586c0'],
  ['entity.name.tag', '#569cd6'],
  ['entity.other.attribute-name', '#9cdcfe'],
  ['string', '#ce9178'],
  ['markup.bold', '#cccccc;font-weight:700'],
  ['markup.inline.raw', '#ce9178'],
  ['punctuation.definition.tag', '#808080'],
]
await oniguruma.loadWASM(await readFile(require.resolve('vscode-oniguruma/release/onig.wasm')))
const grammarPath = join(extension, 'syntaxes/koma.tmLanguage.json')
const registry = new textmate.Registry({
  onigLib: Promise.resolve({
    createOnigScanner: (patterns) => new oniguruma.OnigScanner(patterns),
    createOnigString: (text) => new oniguruma.OnigString(text),
  }),
  loadGrammar: async () => textmate.parseRawGrammar(await readFile(grammarPath, 'utf8'), grammarPath),
})
const grammar = await registry.loadGrammar('text.koma')
const escape = (text) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
function colored(text) {
  let stack = textmate.INITIAL
  return text.split('\n').map((line) => {
    const { tokens, ruleStack } = grammar.tokenizeLine(line, stack)
    stack = ruleStack
    return tokens
      .map(({ startIndex, endIndex, scopes }) => {
        const color = COLORS.find(([scope]) => scopes.some((s) => s.startsWith(scope)))?.[1]
        const piece = escape(line.slice(startIndex, endIndex))
        return color ? `<span style="color:${color}">${piece}</span>` : piece
      })
      .join('')
  })
}

const CHROME = `<!doctype html><html><head><style>
* { box-sizing: border-box; }
body { margin: 0; width: 1000px; height: 562px; overflow: hidden; background: #181818; color: #cccccc;
  font: 12px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; display: grid; grid-template-rows: 30px 1fr 22px; }
.title { display: flex; align-items: center; justify-content: center; position: relative; background: #181818; border-bottom: 1px solid #2b2b2b; color: #9d9d9d; }
.lights { position: absolute; left: 12px; display: flex; gap: 8px; }
.lights i { width: 12px; height: 12px; border-radius: 50%; display: block; }
.panes { display: grid; grid-template-columns: 465px 1fr; min-height: 0; }
.pane { display: grid; grid-template-rows: 35px 1fr; min-height: 0; border-right: 1px solid #2b2b2b; background: #1f1f1f; }
.tabs { display: flex; background: #181818; border-bottom: 1px solid #2b2b2b; }
.tab { display: flex; align-items: center; gap: 6px; padding: 0 14px; background: #1f1f1f; border-top: 1px solid #0078d4; border-right: 1px solid #2b2b2b; color: #ffffff; }
.tab b { color: #4daafc; font: 600 11px ui-monospace, Menlo, monospace; }
.code { font: 12px/18px ui-monospace, "SF Mono", Menlo, monospace; padding-top: 6px; overflow: hidden; white-space: pre; }
.line { display: grid; grid-template-columns: 40px 1fr; height: 18px; }
.line.active { background: #2a2d2e66; outline: 1px solid #282828; }
.no { color: #6e7681; text-align: right; padding-right: 16px; }
.line.active .no { color: #cccccc; }
.cursor { display: inline-block; width: 2px; height: 16px; margin-bottom: -3px; background: #aeafad; }
iframe { border: 0; width: 100%; height: 100%; display: block; }
.status { display: flex; justify-content: space-between; align-items: center; padding: 0 10px; background: #181818; border-top: 1px solid #2b2b2b; color: #9d9d9d; font-size: 11px; }
</style></head><body>
<div class="title"><span class="lights"><i style="background:#ff5f57"></i><i style="background:#febc2e"></i><i style="background:#28c840"></i></span>attention.koma — Visual Studio Code</div>
<div class="panes">
  <div class="pane"><div class="tabs"><div class="tab"><b>[:]</b> attention.koma</div></div><div class="code" id="code"></div></div>
  <div class="pane"><div class="tabs"><div class="tab"><b>[:]</b> Koma Slide Preview</div></div><iframe id="preview"></iframe></div>
</div>
<div class="status"><span>main · Koma LSP: Ready</span><span>UTF-8&nbsp;&nbsp;&nbsp;Koma</span></div>
</body></html>`

const harness = await startHarness()
const browser = await playwright().chromium.launch({ headless: true })
const frames = await mkdtemp(join(tmpdir(), 'koma-screencast-'))
try {
  const page = await browser.newPage({ viewport: { width: 1000, height: 562 }, deviceScaleFactor: 2 })
  await page.setContent(CHROME)
  await page.locator('#preview').evaluate((frame, url) => {
    frame.src = url
  }, harness.origin)
  let preview
  while (!preview) {
    preview = page.frames().find((frame) => frame.url() === harness.origin)
    if (!preview) await page.waitForTimeout(50)
  }
  await preview.waitForFunction(() => window.sent?.some((message) => message.kind === 'ready'))
  let revision = 0
  let shot = 0
  const capture = async (count = 1) => {
    for (let i = 0; i < count; i++)
      await page.screenshot({ path: join(frames, `f${String(shot++).padStart(4, '0')}.png`) })
  }
  /** Show `text` in the editor with the cursor at `line`:`column`, and redraw the preview. */
  const editor = async (text, line, column, redraw = true) => {
    const html = colored(text).map((code, at) => {
      if (at !== line) return `<div class="line"><span class="no">${at + 1}</span><span>${code}</span></div>`
      const raw = text.split('\n')[at]
      const [before] = colored(raw.slice(0, column))
      const [after] = colored(raw.slice(column))
      return `<div class="line active"><span class="no">${at + 1}</span><span>${before}<span class="cursor"></span>${after}</span></div>`
    })
    const clipped = await page.locator('#code').evaluate((node, html) => {
      node.innerHTML = html
      const edge = node.getBoundingClientRect().right
      return [...node.querySelectorAll('.line > span:last-child')]
        .map((span, at) => (span.getBoundingClientRect().right > edge ? at + 1 : 0))
        .filter(Boolean)
    }, html.join(''))
    if (clipped.length) throw new Error(`Editor lines clip at the pane edge: ${clipped.join(', ')}`)
    if (!redraw) return
    revision++
    await preview.evaluate(
      (message) => postMessage(message, '*'),
      { kind: 'snapshot', revision, text, name: 'attention.koma', images: [] },
    )
    await preview.waitForFunction(
      (revision) => document.getElementById('preview').dataset.revision === String(revision),
      revision,
      { timeout: 60_000 },
    )
  }
  const reveal = (slide) => preview.evaluate((page) => postMessage({ kind: 'reveal', page }, '*'), slide)

  // 1. Typing the last bullet redraws the slide as you type.
  const withTyped = (count) =>
    lines.map((line, at) => (at === typedLine ? line.slice(0, indent + count) : line)).join('\n')
  await editor(withTyped(0), typedLine, indent)
  await capture(5)
  for (let typed = 2; typed <= TYPED.length; typed += 2) {
    await editor(withTyped(typed), typedLine, indent + typed)
    await capture()
  }
  await editor(SOURCE, typedLine, indent + TYPED.length)
  await capture(6)
  // 2. Moving the cursor into the next slide shows it.
  await editor(SOURCE, slideTwoLine, 7, false)
  await reveal(1)
  await preview.waitForFunction(() => document.getElementById('position').textContent === '2 / 2')
  await capture(8)
  // 3. Back on slide 1, the quiet Export menu.
  await editor(SOURCE, typedLine, indent + TYPED.length, false)
  await reveal(0)
  await preview.waitForFunction(() => document.getElementById('position').textContent === '1 / 2')
  await capture(3)
  await preview.locator('#export').hover()
  await capture(2)
  await preview.locator('#export').click()
  await preview.getByRole('menuitem', { name: 'PDF' }).hover()
  await capture(10)
  execFileSync('ffmpeg', [
    '-v', 'error', '-y', '-framerate', '6', '-i', join(frames, 'f%04d.png'),
    '-filter_complex', 'split[a][b];[a]palettegen=max_colors=256:stats_mode=diff[p];[b][p]paletteuse=dither=none:diff_mode=rectangle',
    '-loop', '0', output,
  ])
  console.log(`Wrote ${output} (${shot} frames)`)
} finally {
  await browser.close()
  await harness.close()
  await rm(frames, { recursive: true, force: true })
}
