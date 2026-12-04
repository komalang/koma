/**
 * The deck's head read from the Koma AST (LANG-002): what comes before its first page, the deck
 * settings block and the blank lines and comments around it. It sets what the whole deck takes.
 */

import type { ProjectPart } from '../ast/scan'
import { cssSourceOffset, inlineDeckCss, readDeckCssIn } from '../css/deck-css'
import { pageBreakDeclarations } from '../css/flow-columns'
import { migrationNotes } from '../format/migration-hook'
import { type YamlBlock, type YamlSource, yamlBody } from '../parser/yaml-blocks'
import { type Node, node, str, word } from '../tree'
import { writtenFunctions } from './charts/koma-curve'
import { isMotionSetting, readMotionSetting } from './elements/motion'
import type { LogoLines } from './pages/logo'
import { readDocumentType, readPageSize } from './pages/page-size'
import { readClock } from './pages/talk-time'
import {
  BOOLEAN,
  blockedLine,
  DECK_KEYS,
  logoValue,
  OUT_OF_SCOPE,
  type PartFindings,
  type ProjectedSetting,
  partFindings,
  readSettings,
  reservedDelimiter,
  sayInto,
} from './project-common'

export interface Preamble {
  /** The deck: its settings as attributes, its page size last. Its pages are added to it. */
  root: Node
  /** The settings as written (LANG-002), `size` among them. */
  settings: Record<string, string>
  findings: PartFindings
  /** Where the deck's logo settings are written. */
  logo: LogoLines | undefined
  /** The line each setting is written on, for findings about settings together (PAGE-003). */
  settingLines: Record<string, number>
  /** How many authored lines the head holds. */
  lines: number
}

/** Projects the deck's head: its settings block read from its decoded YAML entries. */
export function projectPreamble(
  src: string,
  head: ProjectPart,
  decode: (source: YamlSource) => YamlBlock,
): Preamble {
  const findings = partFindings()
  const say = sayInto(findings.walk)
  const root = node('container')
  root.line = 1
  // Settings are the `key: value` lines between the `===` lines at the top (LANG-002).
  let size = { width: 1920, height: 1080 }
  const settings: Record<string, string> = {}
  const settingLines: Record<string, number> = {}
  const seen = new Set<string>()
  let logo: LogoLines | undefined
  let lines = 0
  /** One setting of the deck's block, as its YAML holds it (LANG-002, LANG-021). */
  const deckSetting = (
    line: ProjectedSetting,
    at: number,
    block: YamlBlock,
    source: YamlSource,
  ) => {
    // `koma` is kept for a future language version (LANG-002); it sets nothing now.
    if (line.key === 'koma') say('warning', 'reserved-setting', at, line.key)
    else if (seen.has(line.key)) say('error', 'duplicate-setting', at, line.key)
    else if (!DECK_KEYS.has(line.key))
      say(
        'warning',
        OUT_OF_SCOPE.has(line.key) ? 'setting-out-of-scope' : 'unknown-setting',
        at,
        line.key,
      )
    else if (
      (line.key === 'logo' || line.key === 'logo-alt') &&
      logoValue(line, line.key) === undefined
    )
      say('warning', 'bad-value', at, line.key)
    else if (line.key === 'logo' || line.key === 'logo-alt') {
      seen.add(line.key)
      settings[line.key] = line.value
      root.attrs.push([line.key, str(line.value)])
      logo ??= {}
      logo[line.key === 'logo' ? 'logo' : 'alt'] = at
    } else if (line.key === 'functions') {
      // The deck's functions for its curves (LANG-031): a mapping of heads to formulas, each
      // read once the theme's are known.
      seen.add(line.key)
      const written = writtenFunctions(block.parsed.values?.get('functions'))
      if (!written) say('warning', 'bad-value', at, 'functions')
      else root.attrs.push(['functions', str(JSON.stringify({ line: at, written }))])
    } else if (line.key === 'css') {
      // The deck's CSS is read by its YAML form (LANG-002); a form it does not take is said.
      seen.add(line.key)
      const css = readDeckCssIn(src, yamlBody(source))
      if (css.invalid) say('warning', 'bad-value', at, line.key)
      else {
        // The former public variables it sets, read until 0.1.0 (THM-022, LANG-040).
        // Former variables and Markdown names that select nothing (THM-022, LANG-038).
        findings.walk.push(...(migrationNotes()?.inlineCss(src, css) ?? []))
        const written = inlineDeckCss(css)
        if (written) root.attrs.push(['css', str(written)])
        // A page break does nothing on a page that never continues: said at its line, and kept
        // (LYT-020).
        for (const piece of css.pieces) {
          if (piece.kind !== 'inline') continue
          for (const found of pageBreakDeclarations(piece.css)) {
            const offset = cssSourceOffset(piece, found.offset)
            const line = offset === undefined ? at : src.slice(0, offset).split('\n').length
            say('warning', 'bad-value', line, `${found.property}: ${found.value}`)
          }
        }
      }
    } else {
      seen.add(line.key)
      settings[line.key] = line.value
      settingLines[line.key] = at
      if (isMotionSetting(line.key)) {
        const motion = readMotionSetting(line.key, line.value)
        if (motion === undefined) {
          delete settings[line.key]
          say('warning', 'bad-value', at, `${line.key}: ${line.value}`)
        } else root.attrs.push([line.key, word(motion)])
      } else if (line.key === 'size') {
        const read = readPageSize(line.value)
        if (read) size = read
        else say('warning', 'bad-size', at, line.value)
      } else if (line.key === 'type') {
        // The deck's kind (PAGE-003), in one spelling; another value is drawn as slides.
        if (readDocumentType(line.value) === undefined)
          say('warning', 'bad-value', at, `type: ${line.value}`)
      } else if (line.key === 'layout') root.attrs.push(['layout', word(line.value)])
      else if (line.key === 'theme') root.attrs.push(['theme', str(line.value)])
      else if (line.key === 'total-duration') {
        // The talk's planned whole (LANG-029); another value plans none, and stays written.
        if (readClock(line.value) === undefined) {
          delete settings[line.key]
          say('warning', 'bad-value', at, `total-duration: ${line.value}`)
        }
      } else if (line.key === 'paginate') {
        if (BOOLEAN.test(line.value)) root.attrs.push(['paginate', word(line.value)])
        else say('warning', 'bad-value', at, `paginate: ${line.value}`)
      } else root.attrs.push([line.key, str(line.value)])
    }
  }
  head.each({
    line({ line }) {
      lines += 1
      reservedDelimiter(line, findings)
      // Content starts a page (`groupPages`): before the first, the head holds only these.
      if (line.kind === 'blocked') blockedLine(line, findings.walk)
      else if (line.kind !== 'blank' && line.kind !== 'comment' && line.kind !== 'front')
        throw Error('Koma AST content outside a page')
    },
    settings({ source, lines: body }) {
      lines += body.length
      if (source.of !== 'deck') throw Error('Koma AST page settings outside a page')
      const block = decode(source)
      readSettings(block, body, findings, (setting, at) => deckSetting(setting, at, block, source))
    },
    notes() {
      throw Error('Koma AST content outside a page')
    },
    memo() {
      throw Error('Koma AST content outside a page')
    },
  })
  root.attrs.push(
    ['w', { type: 'length', n: size.width, unit: 'px' }],
    ['h', { type: 'length', n: size.height, unit: 'px' }],
  )
  return { root, settings, settingLines, findings, logo, lines }
}
