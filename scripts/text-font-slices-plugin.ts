import { createHash } from 'node:crypto'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import type { Plugin } from 'vite'
import { editorFontAssets } from './editor-font-assets.mjs'
import { APP_FACES, cutSlices, resolveAppCacheDir } from './embed-fonts.mjs'

/** The list of what a device holding the app shell keeps at once, in a build. */
export const APP_SHELL = 'app-shell.json'

/** Where the slices are served in a build, beside the whole faces. */
const FOLDER = 'fonts/cjk/slices/'

/**
 * The faces the starter deck's first page is set in, Latin part: fetched with the page, so they
 * are in before the canvas draws, and its text is not set again (and moved) when they arrive.
 */
export const PRELOADED = ['sans-400.latin', 'sans-700.latin']

/**
 * Previously eager routes that must work as soon as a saved deck is ready offline: the presenter
 * view and every part the app loads on first use (`later` in src/app/controller/later.ts).
 */
export const FIRST_USE_MODULES = [
  /\/src\/app\/(?:[^/]+\/)*(AppDialogs|AppExportChoices|AppPropertiesPanel|PdfExportDialog|CompactPageStrip|NotesPanel|PresenterWindow|SlideMenu|GridWorkspace|StartChooser|PageIndicator|PhoneSlideDrawer|ShareDialog)\.tsx$/,
  // Recover and show local drafts and GitHub covers on the first offline open (SRC-010).
  /\/src\/app\/session\/drafts\/(draft-admission|github-draft-save)\.ts$/,
  /\/src\/app\/git\/github-kept\.ts$/,
  /\/src\/io\/github\/github-cover-assets\.ts$/,
  /\/src\/io\/app\/(draft-list|draft-rescue-adoption)\.ts$/,
  /\/src\/present\/Presentation\.tsx$/,
  /\/src\/app\/(?:[^/]+\/)*later-(dialogs|fields|github|panels|presenting|migrations|themes)\.tsx?$/,
  // Keep the deferred example sources alongside the chooser for offline use (SLD-019).
  /\/examples\/chooser\/(webhook|signup|linear-functions|market-square)(\.ja)?\.koma\?raw$/,
  /\/examples\/starters\/(paper-overview(\.ja)?\.koma|assets\/comparison\.(svg|(ja\.)?csv))\?raw$/,
  // A deck's charts, the chart menu's kinds and what inserts one (CHT-003, CHT-005).
  /\/packages\/koma\/src\/render\/(?:[^/]+\/)?chart-draw\.ts$/,
  /\/src\/app\/properties\/graphics\/ChartPreview\.tsx$/,
  /\/src\/app\/properties\/tables\/TableChoices\.tsx$/,
  /\/src\/core\/edit\/(?:[^/]+\/)*chart-insert\.ts$/,
  // What the editors load after the first page: completion, bracket pairs, find and replace
  // (SRC-005, SRC-014, SRC-021, THM-008, FMT-027).
  /\/src\/editor\/editor-extras\.ts$/,
]

/**
 * The code the app fetches when it is first needed that a device holding the app shell (GH-006)
 * keeps at once, not only once used, so it works with no network as it did when it was all in
 * the app's first script: code colouring with the grammars the format pane offers, the PDF, HTML
 * and PowerPoint writers, and the package writer.
 */
export const KEPT_MODULES: readonly RegExp[] = [
  /\/shiki\/dist\/(core|engine-javascript)\.mjs$/,
  /\/@shikijs\/themes\/dist\/github-light\.mjs$/,
  /\/@shikijs\/langs\/dist\/(python|javascript|typescript|c|cpp|java|go|rust|julia|r|matlab|shellscript|json|yaml|html|css|sql|latex|diff)\.mjs$/,
  // Shiki's list of the languages it knows, fetched with the first code that names one (RND-005).
  /\/shiki\/dist\/langs(?:-bundle-full-[\w-]+)?\.mjs$/,
  /\/src\/app\/export\/export-runners\.ts$/,
  // Writing and opening a Koma document package (KDOC-011), fetched when first needed.
  /\/packages\/koma\/src\/io\/public\/komadoc\.ts$/,
  /\/packages\/koma\/src\/export\/(measure|pptx\/pptx|unheld-ends|plain-formulas|omitted-charts|html|PrintDeck)\.tsx?$/,
  // Formulas drawn with no network (MOB-009, EXP-004): the engine, each theme's math font, and
  // every range of the default font, which a page fetches only when a formula first needs it.
  /\/packages\/koma\/src\/render\/math\/mathjax-(svg|fira-font|stix2-font|newcm-font)\.ts$/,
  /\/@mathjax\/mathjax-fira-font\/(?:mjs|js)\/svg\/dynamic\/[\w-]+\.js$/,
  // Japanese phrase breaks where the browser has none, as in the macOS app (THM-001).
  /\/budoux\/module\/(?:index|parser)\.js$/,
  ...FIRST_USE_MODULES,
]

/**
 * The whole faces an HTML file of most decks embeds (EXP-004): body text, its bold, and code. They
 * are kept with the app shell, so a file written with no network right after the first visit has
 * them; the page itself draws with slices, which an HTML file does not use (MOB-009).
 */
export const KEPT_FACES = ['sans-400', 'sans-700', 'mono-400'].map(
  (face) => `fonts/cjk/${face}.woff2`,
)

/** The grammars `KEPT_MODULES` keeps, by Shiki's language id. */
export const KEPT_GRAMMARS = (KEPT_MODULES[2]?.source.match(/\(([^)]+)\)/)?.[1] ?? '').split('|')

/**
 * The slices kept with the app shell: Latin, kana and the commonly used ideographs of every face
 * (about 4.8 MB). The rarer ideographs (about 38 MB) are kept as a page uses them.
 */
export const KEPT_SLICES = /\.(latin|kana|c\d\d)\.woff2$/

/** What the app's build has: a chunk's modules, what it imports and the styles it brings. */
export type BuiltChunk = {
  type: 'chunk'
  fileName: string
  moduleIds: readonly string[]
  imports: readonly string[]
  viteMetadata?: { importedCss: Set<string> } | undefined
}

/** The files of the chunks holding `KEPT_MODULES`, with everything they import, and their styles. */
export function keptChunks(chunks: readonly BuiltChunk[], modules = KEPT_MODULES): string[] {
  const byName = new Map(chunks.map((chunk) => [chunk.fileName, chunk]))
  const kept = new Set<string>()
  const keep = (name: string) => {
    const chunk = byName.get(name)
    if (!chunk || kept.has(name)) return
    kept.add(name)
    for (const css of chunk.viteMetadata?.importedCss ?? []) kept.add(css)
    for (const next of chunk.imports) keep(next)
  }
  for (const chunk of chunks)
    if (chunk.moduleIds.some((id) => modules.some((pattern) => pattern.test(id))))
      keep(chunk.fileName)
  return [...kept].sort()
}

type Face = { family: string; weight: string; file: string; range: string }

/** The `@font-face` rules of the cut slices (`slices.css`), as data. */
export function sliceFaces(css: string): Face[] {
  return [
    ...css.matchAll(
      /font-family:"([^"]+)";font-style:normal;font-weight:([\d ]+);font-display:swap;src:url\("([^"]+)"\) format\("woff2"\);unicode-range:([^;]+);/g,
    ),
  ].map(([, family = '', weight = '', file = '', range = '']) => ({
    family,
    weight,
    file,
    range,
  }))
}

/**
 * The script that declares every slice before the app's code runs: the faces as a table, each
 * `unicode-range` written once and shared by the faces that have the same, so it is a few tens
 * of kilobytes instead of the 350 kB of rules. The style it adds has the mark the app's font
 * loader looks for, so the app does not declare the whole faces as well. The page loads it as a
 * deferred script before its module, so it runs first without holding up the first paint.
 */
export function declareSlices(faces: readonly Face[], base: string): string {
  const ranges: string[] = []
  const at = new Map<string, number>()
  const rows = faces.map(({ family, weight, file, range }) => {
    let index = at.get(range)
    if (index === undefined) {
      index = ranges.length
      ranges.push(range)
      at.set(range, index)
    }
    return [family, weight, file.replace(/\.woff2$/, ''), index]
  })
  const data = JSON.stringify({ base: `${base}${FOLDER}`, ranges, rows })
  return (
    `(function(d){var s=document.createElement('style');s.setAttribute('data-koma-text-fonts','');` +
    `s.textContent=d.rows.map(function(r){return '@font-face{font-family:"'+r[0]+'";font-style:normal;font-weight:'+r[1]+';font-display:swap;src:url("'+d.base+r[2]+'.woff2") format("woff2");unicode-range:'+d.ranges[r[3]]+';}'}).join('\\n');` +
    `document.head.appendChild(s)})(${data})`
  )
}

/** Skip Web CJK font slicing during local desktop builds where whole WOFF2 files are served locally. */
export function shouldSkipFontSlices(env: NodeJS.ProcessEnv = process.env): boolean {
  return env.KOMA_SKIP_FONT_SLICES === '1' || env.KOMA_SKIP_FONT_SLICES === 'true'
}

/**
 * The bundled CJK text faces in the app's build cut into `unicode-range` slices (the try-it
 * embeds' slices, scripts/embed-fonts.mjs), so a page loads only the slices its text uses: an
 * English deck about 50 kB a face instead of 5 MB. The whole faces stay in the build for what
 * embeds them whole (an HTML file, the `koma` command's export page). The development server
 * keeps the whole faces.
 */
export function textFontSlices(env: NodeJS.ProcessEnv = process.env): Plugin {
  const skipSlices = shouldSkipFontSlices(env)
  let base = '/'
  let dir = ''
  let script = ''
  let scriptName = ''
  return {
    name: 'text-font-slices',
    apply: 'build',
    configResolved(config) {
      base = config.base
    },
    async buildStart() {
      if (skipSlices) return
      // Every face the app draws with, the serif one too: the page's slice style is the one the
      // font loader keeps, so a face left out here is not on the page at all (THM-001, THM-015).
      dir = await cutSlices(resolveAppCacheDir(), APP_FACES)
      script = declareSlices(sliceFaces(readFileSync(join(dir, 'slices.css'), 'utf8')), base)
      const hash = createHash('sha256').update(script).digest('base64url').slice(0, 8)
      scriptName = `assets/text-faces-${hash}.js`
    },
    transformIndexHtml: {
      order: 'post',
      handler(html, context) {
        if (skipSlices) return html
        // Only the app's own page; the export page and the review pages keep the whole faces.
        if (!/(^|\/)index\.html$/.test(context.path) || context.path.includes('/review/'))
          return html
        const preload = PRELOADED.map(
          (name) =>
            `<link rel="preload" as="font" type="font/woff2" crossorigin href="${base}${FOLDER}${name}.woff2">`,
        ).join('')
        // Deferred scripts and module scripts run in the order the page names them.
        const declare = `<script defer src="${base}${scriptName}"></script>`
        return html
          .replace(/<script type="module"/, `${declare}<script type="module"`)
          .replace('</head>', `${preload}</head>`)
      },
    },
    generateBundle: {
      // Vite removes JavaScript placeholders for CSS-only chunks before this hook (GH-006).
      order: 'post',
      handler(_options, bundle) {
        if (!skipSlices) this.emitFile({ type: 'asset', fileName: scriptName, source: script })
        // What a device holding the app shell keeps at once (src/app/controller/app-shell.ts).
        const chunks = Object.values(bundle).filter(
          (item): item is typeof item & BuiltChunk => item.type === 'chunk',
        )
        const slices = skipSlices
          ? []
          : readdirSync(dir)
              .filter((name) => KEPT_SLICES.test(name))
              .map((name) => `${FOLDER}${name}`)
        this.emitFile({
          type: 'asset',
          fileName: APP_SHELL,
          source: `${JSON.stringify(
            {
              files: [
                ...keptChunks(chunks),
                ...slices.sort(),
                ...editorFontAssets(process.cwd()).files,
                ...KEPT_FACES,
              ],
              firstUse: keptChunks(chunks, FIRST_USE_MODULES),
            },
            null,
            1,
          )}\n`,
        })
        if (skipSlices) return
        for (const name of readdirSync(dir))
          if (name.endsWith('.woff2') || name === 'OFL.txt')
            this.emitFile({
              type: 'asset',
              fileName: `${FOLDER}${name}`,
              source: readFileSync(join(dir, name)),
            })
      },
    },
  }
}
