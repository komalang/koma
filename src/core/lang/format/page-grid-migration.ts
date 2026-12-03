/**
 * Grids written on `page` in a deck's or a theme's own CSS (THM-023), which the reader says as
 * `legacy-page-grid`: rewritten for the body by `koma format --write`, so the frames stay where
 * they were drawn. A leading row that only skips the page's top becomes the layout's top padding,
 * a closing row that holds no frame becomes the footer band's least height, a closing row that
 * holds frames ends at the body's bottom, and every other `%` is written as a share of the page's
 * height, which it was. The frames' `grid-row` numbers follow their rows. The command line loads
 * it; the app does not.
 */

import * as css from 'css-tree'
import { cssSourceOffset, readDeckCss } from '../css/deck-css'
import { isPage, PAGE_GRID, parse } from '../css/legacy-page-grid'
import type { TextChange } from '../text'

/** A value split at its top-level spaces: `a minmax(0, 1fr) calc(1px + 2px)` is three. */
function tracksOf(value: string): string[] {
  const parts: string[] = []
  let depth = 0
  let from = 0
  for (let index = 0; index <= value.length; index++) {
    const char = value[index]
    if (char === '(') depth++
    else if (char === ')') depth = Math.max(0, depth - 1)
    else if (char === undefined || (/\s/.test(char) && depth === 0)) {
      const part = value.slice(from, index).trim()
      if (part) parts.push(part)
      from = index + 1
    }
  }
  return parts
}

const PAGE_HEIGHT = 'var(--page-height,1080px)'

/** A track that takes the same length whatever its frames hold. */
const fixedTrack = (track: string) =>
  !/^(?:minmax|fit-content|repeat)\(|^(?:auto|min-content|max-content)$/i.test(track) &&
  !/\dfr\b/.test(track)

/** `value` with each `%` written as that share of the page's height, which a page row's was. */
function pageShares(value: string): string {
  return value.replace(/(-?(?:\d+\.?\d*|\.\d+))%/g, (_all, n: string) =>
    n === '100' ? PAGE_HEIGHT : `${PAGE_HEIGHT}*${n}/100`,
  )
}

/** A length as a term of a `calc()`: its inside when it is one. */
const term = (value: string) => {
  const inner = /^calc\((.*)\)$/s.exec(value.trim())?.[1]
  return inner ?? value.trim()
}

/** The rows a grid-row value names: its first line, or both of `a / b`. */
const rowNumbers = (value: string) =>
  value.split('/').map((part) => Number.parseInt(part.trim(), 10))

/** One replacement in a sheet's text. */
interface CssEdit {
  from: number
  to: number
  insert: string
}

/**
 * The edits that write each grid on `page` in `sheet` for the body (THM-023), so its frames stay
 * where they were drawn. A page rule's new rules follow it on lines of their own; the caller
 * indents them as the page rule is.
 */
function pageGridEdits(sheet: string): CssEdit[] {
  const tree = parse(sheet)
  if (!tree) return []
  const edits: CssEdit[] = []
  const blocks = new Set<css.List<css.CssNode>>()
  css.walk(tree, {
    visit: 'Rule',
    enter(rule, _item, list) {
      if (isPage(rule) && list) blocks.add(list)
    },
  })
  for (const list of blocks) {
    const rules = list.toArray().filter((node): node is css.Rule => node.type === 'Rule')
    for (const page of rules.filter(isPage)) {
      const declarations = page.block.children
        .toArray()
        .filter((node): node is css.Declaration => node.type === 'Declaration')
      const grid = declarations.filter((d) => PAGE_GRID.has(d.property.toLowerCase()))
      if (!grid.length || !page.loc) continue
      const declared = (name: string) => {
        const found = grid.findLast((d) => d.property.toLowerCase() === name)
        return found ? css.generate(found.value).trim() : undefined
      }
      // The frames the grid places, with the rows they name.
      const frames = rules.flatMap((rule) =>
        rule === page
          ? []
          : rule.block.children
              .toArray()
              .filter(
                (d): d is css.Declaration =>
                  d.type === 'Declaration' && d.property.toLowerCase() === 'grid-row',
              )
              .map((d) => ({ declaration: d, rows: rowNumbers(css.generate(d.value)) })),
      )
      // `a / b` spans the rows from line a to line b.
      const used = new Set(
        frames.flatMap(({ rows: [from = 0, to] }) =>
          to !== undefined && to > from
            ? Array.from({ length: to - from }, (_, i) => from + i)
            : [from],
        ),
      )
      const tracks = tracksOf(declared('grid-template-rows') ?? '')
      const page_: string[] = []
      const footer: string[] = []
      let shift = 0
      if (tracks.length > 1 && fixedTrack(tracks[0] as string) && !used.has(1)) {
        page_.push(`padding-top: ${pageShares(tracks.shift() as string)}`)
        shift = 1
      }
      const last = tracks.length + shift
      const closing = tracks.at(-1)
      if (closing !== undefined && tracks.length > 1 && fixedTrack(closing)) {
        if (!used.has(last)) {
          tracks.pop()
          footer.push(`min-height: calc(${term(pageShares(closing))} - var(--page-padding-bottom))`)
        } else if (/(^|[^\d.])100%/.test(closing))
          tracks[tracks.length - 1] =
            `calc(${term(pageShares(closing)).replace(PAGE_HEIGHT, `${PAGE_HEIGHT} - var(--page-padding-bottom) - var(--koma-footer-min)`)})`
      }
      const body = [
        ...(tracks.length ? [`grid-template-rows: ${tracks.map(pageShares).join(' ')}`] : []),
        ...['grid-template-columns', 'row-gap'].flatMap((name) => {
          const value = declared(name)
          return value ? [`${name}: ${pageShares(value)}`] : []
        }),
      ]
      // What the page rule writes besides its grid stays on the page; a cut it names is a share
      // of the page's height, as the rows that use it now are.
      const kept = declarations
        .filter((d) => !grid.includes(d))
        .map((d) => {
          const text = css.generate(d.value)
          const value = d.property.startsWith('--koma-g') ? pageShares(text) : text
          return `${d.property}: ${value.trim()}${d.important ? ' !important' : ''}`
        })
      const written = [
        ...(kept.length || page_.length ? [`page { ${[...kept, ...page_].join('; ')}; }`] : []),
        ...(body.length ? [`page-body { ${body.join('; ')}; }`] : []),
        ...(footer.length ? [`page-footer { ${footer.join('; ')}; }`] : []),
      ]
      edits.push({
        from: page.loc.start.offset,
        to: page.loc.end.offset,
        insert: written.join('\n'),
      })
      if (!shift) continue
      for (const { declaration, rows } of frames) {
        if (!declaration.loc || rows.some((row) => !Number.isFinite(row) || row < 1)) continue
        edits.push({
          from: declaration.loc.start.offset,
          to: declaration.loc.end.offset,
          insert: `grid-row: ${rows.map((row) => row - shift).join(' / ')}`,
        })
      }
    }
  }
  return edits.sort((a, b) => a.from - b.from)
}

/** `sheet` with each grid on `page` written for the body, new rules indented as their page rule. */
export function rewritePageGrids(sheet: string): string {
  let out = sheet
  for (const edit of pageGridEdits(sheet).reverse()) {
    const start = sheet.lastIndexOf('\n', edit.from - 1) + 1
    const indent = /^[ \t]*/.exec(sheet.slice(start, edit.from))?.[0] ?? ''
    out = out.slice(0, edit.from) + edit.insert.replaceAll('\n', `\n${indent}`) + out.slice(edit.to)
  }
  return out
}

/**
 * `source` with each grid its own CSS writes on `page` written for the body (THM-023); the same
 * text when there is none, or when a rule cannot be found in the text as written.
 */
function migratePageGrids(source: string): string {
  const edits: { from: number; to: number; insert: string }[] = []
  for (const piece of readDeckCss(source).pieces) {
    if (piece.kind !== 'inline') continue
    for (const edit of pageGridEdits(piece.css)) {
      const from = cssSourceOffset(piece, edit.from)
      const to = cssSourceOffset(piece, edit.to)
      if (from === undefined || to === undefined) return source
      // New rules stand on lines of their own, indented as the rule they come from.
      const start = source.lastIndexOf('\n', from - 1) + 1
      const indent = /^[ \t]*/.exec(source.slice(start, from))?.[0] ?? ''
      edits.push({ from, to, insert: edit.insert.replaceAll('\n', `\n${indent}`) })
    }
  }
  let out = source
  for (const edit of edits.sort((a, b) => b.from - a.from))
    out = out.slice(0, edit.from) + edit.insert + out.slice(edit.to)
  return out
}

/** One change that turns `from` into `to`, from their first difference to their last. */
function wholeChange(from: string, to: string): TextChange {
  let start = 0
  while (start < from.length && start < to.length && from[start] === to[start]) start++
  let end = 0
  while (
    end < from.length - start &&
    end < to.length - start &&
    from[from.length - 1 - end] === to[to.length - 1 - end]
  )
    end++
  return { from: start, to: from.length - end, insert: to.slice(start, to.length - end) }
}

/**
 * `format` of `written`, after `koma format --write` (`visual`) writes each grid on `page` for the
 * body (THM-023, `legacy-page-grid`): one change from the first difference to the last.
 */
export function withPageGridMigration<F extends { changes: readonly TextChange[] }>(
  written: string,
  range: { from: number; to: number } | undefined,
  visual: boolean,
  format: (text: string, range?: { from: number; to: number }) => F,
): F {
  const migrated = visual && !range ? migratePageGrids(written) : written
  if (migrated === written) return format(written, range)
  const done = format(migrated)
  let out = migrated
  for (const change of [...done.changes].reverse())
    out = out.slice(0, change.from) + change.insert + out.slice(change.to)
  return { ...done, changes: [wholeChange(written, out)] }
}
