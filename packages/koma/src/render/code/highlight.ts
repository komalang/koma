/**
 * Code colouring with Shiki (RND-005). Grammars load asynchronously, so a
 * deck's languages are loaded first (`loadLanguages`) and colouring itself
 * stays synchronous: code in a language not loaded yet, or unknown to Shiki,
 * is shown uncoloured. Koma is coloured without Shiki (koma-code.ts). Each
 * load bumps `highlightVersion` so cached slide HTML drawn before it is redrawn. Shiki's list of
 * the languages it knows is fetched with the first code that names a language, not with the app.
 */
import type { HighlighterCore } from 'shiki/core'
import type { Document } from '../../core/model/deck'
import { escapeHtml } from '../html'
import { type CodeToken, komaCodeLines, komaCodeTokens } from '../koma/koma-code'
import { fencesOf } from './fence'

const THEME = 'github-light'

let highlighter: Promise<HighlighterCore> | null = null
let ready: HighlighterCore | null = null
let version = 0

/** Changes whenever more code can be coloured than before. */
export const highlightVersion = () => version

type Grammars = typeof import('shiki/langs')['bundledLanguages']

let grammars: Promise<Grammars> | null = null

/** Shiki's grammars by language id and alias, fetched once and only when code names a language. */
const loadGrammars = (): Promise<Grammars> => {
  grammars ??= import('shiki/langs').then(
    (module) => module.bundledLanguages,
    (error: unknown) => {
      grammars = null
      throw error
    },
  )
  return grammars
}

/** Shiki and its regular-expression engine are fetched with the first code to colour. */
function load(): Promise<HighlighterCore> {
  highlighter ??= Promise.all([import('shiki/core'), import('shiki/engine/javascript')]).then(
    ([{ createHighlighterCore }, { createJavaScriptRegexEngine }]) =>
      createHighlighterCore({
        themes: [import('shiki/themes/github-light.mjs')],
        langs: [],
        engine: createJavaScriptRegexEngine(),
      }),
  )
  return highlighter
}

/** Loads the grammars for these languages; unknown names are skipped. */
export async function loadLanguages(languages: readonly string[]): Promise<void> {
  // A deck with no code in a named language has nothing to colour: nothing is fetched for it.
  if (!languages.some((name) => name !== 'koma')) return
  const bundled = await loadGrammars()
  const isBundled = (language: string): language is keyof Grammars =>
    Object.hasOwn(bundled, language)
  // A deck with no code Shiki knows has nothing to colour: Shiki is not fetched for it.
  if (!highlighter && !languages.some(isBundled)) return
  const core = await load()
  const loaded = new Set(core.getLoadedLanguages())
  const missing = [...new Set(languages)].filter((name) => isBundled(name) && !loaded.has(name))
  if (missing.length > 0) {
    await core.loadLanguage(...missing.map((name) => bundled[name as keyof Grammars]()))
  }
  if (ready !== core || missing.length > 0) {
    ready = core
    version++
  }
}

/** The language names on every fenced code block in the deck, in order of first use. */
export const codeLanguages = (deck: Document): string[] => [
  ...new Set(fencesOf(deck).flatMap((fence) => (fence.language ? [fence.language] : []))),
]

/**
 * Coloured HTML for each line of `code`, or null when the language is not loaded. Koma is coloured
 * by its own tagger, as the source pane colours it, and needs nothing loaded (LANG-018).
 */
export function highlightLines(code: string, language: string): string[] | null {
  if (language === 'koma') return komaCodeLines(code)
  if (!ready || !language || !ready.getLoadedLanguages().includes(language)) return null
  const { tokens } = ready.codeToTokens(code, { lang: language, theme: THEME })
  return tokens.map((line) =>
    line
      .map((token) => {
        const style = token.color ? ` style="color:${token.color}"` : ''
        return `<span${style}>${escapeHtml(token.content)}</span>`
      })
      .join(''),
  )
}

/**
 * The coloured runs of `code`, with offsets in it, or null when the language is not loaded: what
 * `highlightLines` draws, for an editor that colours the code as the slide does (BOX-001).
 */
export function codeTokens(code: string, language: string): CodeToken[] | null {
  if (language === 'koma') return komaCodeTokens(code)
  if (!ready || !language || !ready.getLoadedLanguages().includes(language)) return null
  const { tokens } = ready.codeToTokens(code, { lang: language, theme: THEME })
  return tokens.flat().flatMap((token) =>
    token.color && token.content
      ? [
          {
            from: token.offset,
            to: token.offset + token.content.length,
            style: `color:${token.color}`,
          },
        ]
      : [],
  )
}

export type { CodeToken }

/** Coloured HTML for the inside of `<code>`, or null when the language is not loaded. */
export const highlight = (code: string, language: string): string | null =>
  highlightLines(code, language)?.join('\n') ?? null

/**
 * The languages the format pane offers for a code block (FP-015), as `lang` writes them. Any other
 * name Shiki knows still colours; it is written in the source.
 */
export const CODE_LANGUAGE_CHOICES: readonly string[] = [
  'python',
  'javascript',
  'typescript',
  'c',
  'cpp',
  'java',
  'go',
  'rust',
  'julia',
  'r',
  'matlab',
  'bash',
  'json',
  'yaml',
  'html',
  'css',
  'sql',
  'latex',
  'diff',
]
