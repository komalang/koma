/**
 * One page resolved (LANG-010, ADR-0020): its slots placed on its layout and what does not fit
 * said. A page is resolved from its own projected node and what the deck gives it, which the
 * caller works out once for every page; it changes that node, and what slot placement and curves
 * keep for that node's own elements, and nothing else, and returns what it finds, so it can be
 * resolved on its own.
 */

import type { Finding } from '../../core'
import { attr, isElement, type Node, nodes, text, walk } from '../../tree'
import { compileChartFormulas, keepChartFormulas, readChart } from '../charts/chart'
import { type Definitions, problemText } from '../charts/formula'
import { curveFormula, curveProgram, keepCurveProgram, readKomaCurve } from '../charts/koma-curve'
import { LINE_ENDS, pageIds, readKomaLine } from '../elements/koma-line'
import { supportsKomaRotation } from '../elements/koma-rotation'
import { placeFootnotes, takeFootnotes } from '../footnotes'
import { headingContent } from '../heading-content'
import type { NameLine } from '../project-page'
import { defaultLayoutFor, placeSlots } from '../slot-placement'
import { splitRegions } from '../split'
import { type KnownTags, resolvePageTags } from '../unknown-tags'
import type { CustomKomaLayouts } from './koma-layouts'
import { type DeckLogo, pageLogo, placeLogo } from './logo'
import { pagePadding, type ThemePadding } from './page-padding'
import type { DocumentType } from './page-size'

/** What the deck gives each of its pages to resolve: the same for every page of one deck. */
export interface PageResolveContext {
  /** The tags Koma and the theme define (LANG-006). */
  tags: KnownTags
  /** The names the theme gives: its tags and the frames of its layouts (LANG-007, THM-011). */
  themeNames: ReadonlySet<string>
  layouts: CustomKomaLayouts | undefined
  /** The deck's own layout, which a page without one takes (LANG-020). */
  layout: string | undefined
  /** What sets each page's padding (LANG-008): the deck's kind and size, its CSS, the theme's. */
  kind: DocumentType
  size: { width: number; height: number }
  css: string
  theme: ThemePadding | undefined
  logo: DeckLogo
  /** The functions the deck's curves may call (LANG-031). */
  definitions: Definitions
  /** What the projection said that the resolution says only once. */
  said: readonly Finding[]
}

/** A page resolved: what it found, kind by kind, and what the deck needs to say the rest. */
export interface ResolvedPage {
  /** Elements whose tag is not known, said before anything else the resolution finds. */
  unknownTags: Finding[]
  /** Name lines the theme knows as a tag or a frame, said next. */
  nameText: Finding[]
  /** Everything else, in the order it was found. */
  findings: Finding[]
  /** The ids the page holds before its slots are placed, to say a line names another page's. */
  ids: ReadonlySet<string>
  /** Each `unknown-target` in `findings`, with the id it names (INS-010). */
  targets: ReadonlyMap<Finding, string>
}

/** Resolves `page` in place (LANG-010) with what its deck gives it. */
export function resolvePage(
  page: Node,
  names: readonly NameLine[],
  context: PageResolveContext,
): ResolvedPage {
  const unknownTags: Finding[] = []
  resolvePageTags(page, unknownTags, context.tags)
  const nameText: Finding[] = []
  for (const { name, line, detail } of names)
    if (context.themeNames.has(name))
      nameText.push({ level: 'note', code: 'name-without-colon', line, detail })
  resolveCombinedEmphasis(page)
  const pageIdsBefore = pageIds(page)
  // Findings the projection already said once are not said again. Only those and the page's own
  // count: a slot or title the resolution checks is written, so its line or range is the page's.
  const findings: Finding[] = [...context.said]
  const start = findings.length
  const targets = new Map<Finding, string>()
  const logo = pageLogo(context.logo, page)
  const notes = takeFootnotes(page)
  const bodiesWithGeometry = new Set(
    nodes(page).filter(
      (item) =>
        text(item, 'role') === 'main' &&
        item.attrs.some(([key]) => ['x', 'y', 'w', 'h'].includes(key)),
    ),
  )
  const padding = (name: string) =>
    pagePadding({
      kind: context.kind,
      size: context.size,
      layout: name,
      classes: text(page, 'class')?.split(/\s+/).filter(Boolean) ?? [],
      sheets: [context.css, text(page, 'css') ?? ''],
      theme: context.theme,
    })
  placeSlots(
    page,
    findings,
    context.layout ?? defaultLayoutFor(context.kind),
    logo !== undefined,
    context.layouts,
    padding,
  )
  const title = nodes(page).find((k) => text(k, 'role') === 'title')
  if (title && title.children.length > 0 && !headingContent(nodes(title))) {
    if (
      !findings.some((f) => f.code === 'complex-title-content' && f.range?.from === title.src?.from)
    ) {
      findings.push({
        level: 'warning',
        code: 'complex-title-content',
        ...(title.line === undefined ? {} : { line: title.line }),
        ...(title.src ? { range: { from: title.src.from, to: title.src.to } } : {}),
        detail: 'A title should contain one heading body; all blocks are retained as flow content.',
      })
    }
  }
  if (logo) placeLogo(logo, page)
  splitRegions(page, findings)
  placeFootnotes(page, notes, findings, bodiesWithGeometry)
  const topLevel = new Set(nodes(page))
  const ids = pageIds(page)
  walk(page, (element) => {
    // A curve's formula with the deck's and the theme's functions (LANG-031).
    if (isElement(element) && text(element, 'name') === 'curve') {
      const curve = readKomaCurve(element)
      if (!curve.problems.includes('f')) {
        const compiled = curveFormula(curve.curve.f, context.definitions)
        if ('fn' in compiled)
          keepCurveProgram(element, {
            fn: compiled.fn,
            program: curveProgram(curve.curve.f, context.definitions),
          })
        else
          findings.push({
            level: 'warning',
            code: 'bad-value',
            ...(element.line === undefined ? {} : { line: element.line }),
            ...(element.src
              ? { range: { from: element.src.head.from, to: element.src.head.to } }
              : {}),
            detail: `curve f: ${problemText(compiled.problem)}`,
          })
      }
    }
    // A chart's formulas with the deck's and the theme's functions (CHT-001).
    if (isElement(element) && text(element, 'name') === 'chart') {
      const { chart } = readChart(element)
      if (chart.source === 'f' && chart.formulas.length) {
        const compiled = compileChartFormulas(chart.formulas, context.definitions)
        if ('fns' in compiled) keepChartFormulas(element, compiled)
        else
          findings.push({
            level: 'warning',
            code: 'bad-value',
            ...(element.line === undefined ? {} : { line: element.line }),
            ...(element.src
              ? { range: { from: element.src.head.from, to: element.src.head.to } }
              : {}),
            detail: `chart f: ${compiled.problem}`,
          })
      }
    }
    // A line connects boxes on its own page (INS-010): one it cannot find there is not drawn.
    if (isElement(element) && text(element, 'name') === 'line') {
      const line = readKomaLine(element).line
      for (const end of LINE_ENDS) {
        const target = line[end.key]
        if (!target || ids.has(target.id)) continue
        const finding: Finding = {
          level: 'warning',
          code: 'unknown-target',
          ...(element.line === undefined ? {} : { line: element.line }),
          ...(element.src
            ? { range: { from: element.src.head.from, to: element.src.head.to } }
            : {}),
          detail: `${end.key}=#${target.id}`,
        }
        findings.push(finding)
        targets.set(finding, target.id)
      }
    }
    if (
      isElement(element) &&
      attr(element, 'rotate') &&
      (!topLevel.has(element) || !supportsKomaRotation(element))
    ) {
      findings.push({
        level: 'warning',
        code: 'unsupported-rotation',
        ...(element.line === undefined ? {} : { line: element.line }),
        ...(element.src ? { range: { from: element.src.from, to: element.src.to } } : {}),
        detail:
          'rotate: rotation requires a page-level element without nested elements other than footer',
      })
    }
    return undefined
  })
  return {
    unknownTags,
    nameText,
    findings: findings.slice(start),
    ids: pageIdsBefore,
    targets,
  }
}

/** `***x***` reads as strong around emphasis (LANG-011). */
function resolveCombinedEmphasis(root: Node): void {
  const visit = (parent: Node) => {
    // Each candidate is replaced where it stands; a list with none is left as it is.
    const children = parent.children
    for (let i = 0; i < children.length; i++) {
      const child = children[i]
      if (child === undefined || typeof child === 'string') continue
      visit(child)
      const strong = child.head === 'combined-emphasis-candidate' ? child.children[0] : undefined
      if (strong && typeof strong !== 'string') {
        if (children === parent.children) parent.children = [...children]
        parent.children[i] = strong
      }
    }
  }
  visit(root)
}
