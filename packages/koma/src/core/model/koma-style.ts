import * as csstree from 'css-tree'
import { parseKomaCss } from '../lang/css/css-syntax'
import { columnDeclaration, flowSpacing } from '../lang/css/flow-spacing'
import {
  type KomaStyleSelector,
  komaSelectorToCss,
  readKomaStyleSelectorList,
  selectorMembers,
  unmatchedPartName,
} from '../lang/css/style-selector'
import { pageBorderProperty } from '../lang/semantics/pages/page-border'
import { paddingSides } from '../lang/semantics/pages/page-padding'
import { documentCssImagePath, documentCssImages } from './resources/document-css-images'
import { leaveOutUnread, mirrorDeclarations } from './themes/css-passes'
import { editorOver, editorTextRule } from './themes/editor-text-look'
import {
  bandDeclarations,
  isPageBand,
  PAGE_BANDS,
  pageGridDeclaration,
  pagePaddingDeclarations,
} from './themes/page-bands'
import { checkThemeDeclarations, mirrorRoleDeclarations } from './themes/theme-css'

/** What a page rule weighs beyond its scope, as `page-number` and element rules do. */
const PAGE_WEIGHT = ':is(.koma-style-specificity,*)'

/** `page` alone or with one class: the only ways a rule selects the page (LANG-020). */
const pageSelector = (selector: KomaStyleSelector) =>
  selector.tag === 'page' && !selector.id && !selector.part && selector.classes.length <= 1

/** The page's own number, which Koma draws (LANG-020): selected by its reserved name alone. */
const PAGE_NUMBER = 'page-number'

/** A problem in a sheet, at its offset in the sheet's text when it has one. */
export interface CssIssue {
  detail: string
  offset?: number
  /** A declaration left out for what it loads: a file outside the theme or one it lacks. */
  load?: true
}

/** A layout's name as a theme declares it (THM-011). */
const LAYOUT_NAME = /^[\p{L}_][\p{L}\p{N}_-]*$/u

/**
 * Compile the deliberately limited Koma selector language for a slide or theme.
 * The caller supplies a generated, non-user-controlled slide scope. Keyframe
 * names in theme CSS are not yet isolated across themes; callers must account for that.
 */
export function compileKomaStyle(
  source: string,
  scope: string,
  kind: 'slide' | 'theme' = 'slide',
  resources: {
    resolve?: (path: string) => string | undefined
    localOnly?: boolean
    scopedKeyframes?: boolean
    /**
     * The attribute of the slide that names `scope`: `data-koma-css` for a page's own rules, or
     * `data-koma-doc-css` for a document's rules that all its pages share on a screen (SRC-004).
     */
    scopeAttribute?: 'data-koma-css' | 'data-koma-doc-css'
  } = {},
): { css: string; problems: string[]; issues: CssIssue[] } {
  if (!/^[a-zA-Z0-9_-]+$/.test(scope))
    return {
      css: '',
      problems: ['Invalid slide scope'],
      issues: [{ detail: 'Invalid slide scope' }],
    }
  const problems: string[] = []
  const issues: CssIssue[] = []
  const report = (detail: string, at?: number | csstree.CssNode, load?: boolean) => {
    problems.push(detail)
    const offset = typeof at === 'number' ? at : at?.loc?.start.offset
    issues.push({ detail, ...(offset === undefined ? {} : { offset }), ...(load ? { load } : {}) })
  }
  const broken: number[] = []
  let sheet: csstree.CssNode
  try {
    sheet = parseKomaCss(source, {
      positions: true,
      parseCustomProperty: true,
      onParseError: (error) => {
        broken.push(error.offset)
        report(error.message, error.offset)
      },
    })
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error)
    return { css: '', problems: [detail], issues: [{ detail }] }
  }
  if (broken.length) leaveOutUnread(sheet)
  const root =
    kind === 'slide'
      ? `:where(.slide[${resources.scopeAttribute ?? 'data-koma-css'}="${scope}"])`
      : `:where([data-deck-theme="${scope}"] .slide)`
  const generated = new WeakSet<csstree.CssNode>()
  const layouts = new WeakMap<csstree.CssNode, string>()
  csstree.walk(sheet, {
    visit: 'Atrule',
    enter(node, item, list) {
      const at = csstree.ident.decode(node.name).toLowerCase()
      if (at === 'layout') {
        // Rules for the pages of one layout (LANG-026): `@layout cover { subtitle { … } }`.
        const name = node.prelude ? csstree.generate(node.prelude).trim() : ''
        if (
          !LAYOUT_NAME.test(name) ||
          !node.block ||
          !list ||
          node.block.children.some((child) => child.type !== 'Rule')
        ) {
          report(`@${node.name} needs one layout name and a block of rules`, node)
          list?.remove(item)
          return csstree.walk.skip
        }
        layouts.set(node.block, name)
      } else if (
        !['media', 'supports'].includes(at) &&
        !(kind === 'theme' && ['font-face', 'keyframes', '-webkit-keyframes'].includes(at)) &&
        !(resources.scopedKeyframes && ['keyframes', '-webkit-keyframes'].includes(at))
      ) {
        report(`@${node.name} is not supported by this compiler`, node)
        list?.remove(item)
        return csstree.walk.skip
      }
      // An at-rule whose condition the parser could not read is left out; the error is said.
      const loc = node.prelude?.type === 'Raw' ? node.prelude.loc : undefined
      if (loc && broken.some((at) => loc.start.offset <= at && at <= loc.end.offset)) {
        list?.remove(item)
        return csstree.walk.skip
      }
    },
  })
  mirrorDeclarations(sheet)
  mirrorRoleDeclarations(sheet)
  if (kind === 'theme')
    checkThemeDeclarations(sheet, resources.resolve, report, resources.localOnly)
  else {
    try {
      documentCssImages(source)
      csstree.walk(sheet, (node) => {
        if (
          node.type === 'Declaration' &&
          ['behavior', '-moz-binding'].includes(node.property.toLowerCase())
        )
          report(`${node.property} is not allowed`, node)
        if (node.type !== 'Url') return
        const path = documentCssImagePath(node.value)
        const resolved = resources.resolve?.(path)
        if (!resolved) {
          report(`Missing approved CSS image: ${path}`, node)
          return
        }
        node.value = resolved
      })
    } catch (error) {
      report(error instanceof Error ? error.message : String(error))
    }
  }
  csstree.walk(sheet, {
    visit: 'Rule',
    enter(node, item, list) {
      if (generated.has(node)) return
      if (this.atrule && /keyframes$/i.test(csstree.ident.decode(this.atrule.name))) return
      // A rule Koma does not apply is said where it is written and left out alone (THM-005).
      const leaveOut = (detail: string) => {
        report(detail, node)
        list?.remove(item)
        return csstree.walk.skip
      }
      if (this.rule) return leaveOut('Nested CSS rules are not supported')
      if (node.prelude.type !== 'SelectorList') return leaveOut('Unsupported selector')
      const input = csstree.generate(node.prelude)
      // A Markdown name in a form that selects nothing is said by the reader (LANG-038); the rule
      // is left out alone, and the rest of the sheet applies.
      if (selectorMembers(input).some((member) => unmatchedPartName(member) !== undefined)) {
        list?.remove(item)
        return
      }
      const selectors = readKomaStyleSelectorList(input)
      if (!selectors) return leaveOut(`Unsupported Koma selector: ${input}`)
      const layout = this.atrule?.block ? layouts.get(this.atrule.block) : undefined
      // `page` is the page itself, never an element written in the source: alone or with one class.
      if (selectors.some((selector) => selector.tag === 'page' && !pageSelector(selector)))
        return leaveOut(`Unsupported Koma selector: ${input}; the page takes page or page.class`)
      // `page-number` is the number Koma draws on the page, never an element: it takes no id or class.
      if (
        selectors.some(
          (selector) =>
            selector.tag === PAGE_NUMBER &&
            (selector.id || selector.classes.length > 0 || selector.part),
        )
      )
        return leaveOut(`Unsupported Koma selector: ${input}; the page number takes page-number`)
      // The page's bands are what Koma draws inside its padding (THM-023): each alone, by its name.
      const bands = selectors.filter((selector) => isPageBand(selector.tag))
      if (bands.length) {
        if (
          bands.length < selectors.length ||
          bands.some((band) => band.id || band.classes.length > 0 || band.part)
        )
          return leaveOut(`Unsupported Koma selector: ${input}; a page band takes its name alone`)
        bandDeclarations(node.block, bands[0]?.tag as string, report)
        node.prelude = csstree.parse(scoped(selectors, layout), {
          context: 'selectorList',
        }) as csstree.SelectorList
        return
      }
      // A rule for the page and for elements both is two: the page's takes its padding and its
      // border apart.
      const pages = selectors.filter((selector) => selector.tag === 'page')
      // A grid on the page itself is the former layout grid: left out, said by the reader as
      // `legacy-page-grid`, since the grid is the body's (THM-023).
      if (pages.length === selectors.length)
        node.block.children = node.block.children.filter((child) => !pageGridDeclaration(child))
      // The page's columns are its own flow's (LYT-019): what it holds without x or y, inside
      // its padding, runs in them; the page itself stays as it is drawn.
      if (pages.length && list && item && csstree.find(node.block, columnDeclaration)) {
        const flow = csstree.clone(node) as csstree.Rule
        generated.add(flow)
        flow.prelude = csstree.parse(
          pages
            .map((page) => `${scoped([page], layout)}>.koma-page-body>.koma-page-flow`)
            .join(','),
          { context: 'selectorList' },
        ) as csstree.SelectorList
        flow.block.children = flow.block.children.filter(columnDeclaration)
        list.insert(list.createItem(flow), item.next)
        if (pages.length < selectors.length) {
          const others = csstree.clone(node) as csstree.Rule
          generated.add(others)
          others.prelude = csstree.parse(
            scoped(
              selectors.filter((selector) => selector.tag !== 'page'),
              layout,
            ),
            { context: 'selectorList' },
          ) as csstree.SelectorList
          others.block.children = others.block.children.filter(columnDeclaration)
          list.insert(list.createItem(others), item.next)
        }
        node.block.children = node.block.children.filter((child) => !columnDeclaration(child))
      }
      // The space between what an element's flow holds, and around it in its own (THM-032).
      const elements = selectors.filter(
        (selector) => selector.tag !== 'page' && selector.tag !== PAGE_NUMBER && !selector.part,
      )
      if (elements.length && list && item)
        for (const spacing of flowSpacing(
          node,
          elements.map((element) => scoped([element], layout)),
          kind,
        ).reverse()) {
          generated.add(spacing)
          list.insert(list.createItem(spacing), item.next)
        }
      const padded = csstree.find(
        node.block,
        (child) => child.type === 'Declaration' && !!paddingSides(child.property, 'x'),
      )
      const bordered = csstree.find(
        node.block,
        (child) => child.type === 'Declaration' && pageBorderProperty(child.property),
      )
      if (pages.length && (padded || bordered)) {
        let rule = node
        let at = item
        if (pages.length < selectors.length) {
          rule = csstree.clone(node) as csstree.Rule
          generated.add(rule)
          at = list?.createItem(rule)
          if (at) list?.insert(at, item?.next ?? null)
          rule.prelude = csstree.parse(scoped(pages, layout), {
            context: 'selectorList',
          }) as csstree.SelectorList
          selectors.splice(0, selectors.length, ...selectors.filter((s) => s.tag !== 'page'))
        }
        pagePaddingDeclarations(rule.block)
        // The page's border is drawn inside it, on its own layer, so nothing on it moves
        // (PAGE-008): the same declarations, for that layer, right after the rule.
        if (bordered) {
          const edges = csstree.clone(rule) as csstree.Rule
          generated.add(edges)
          edges.prelude = csstree.parse(
            pages.map((page) => `${scoped([page], layout)}>.page-border`).join(','),
            { context: 'selectorList' },
          ) as csstree.SelectorList
          edges.block.children = edges.block.children.filter(
            (child) => child.type === 'Declaration' && pageBorderProperty(child.property),
          )
          rule.block.children = rule.block.children.filter(
            (child) => !(child.type === 'Declaration' && pageBorderProperty(child.property)),
          )
          list?.insert(list.createItem(edges), at?.next ?? null)
        }
      }
      node.prelude = csstree.parse(scoped(selectors, layout), {
        context: 'selectorList',
      }) as csstree.SelectorList
      // Text with classes keeps its look in the in-place editor over the page (BOX-011).
      const words = selectors.filter(
        (selector) =>
          !selector.part &&
          !selector.previous &&
          (selector.tag === 'span' ||
            (selector.tag === undefined && (selector.classes.length > 0 || !!selector.id))),
      )
      const editor =
        layout === undefined && words.length
          ? editorTextRule(
              words.map((selector) => `${editorOver(root)} ${komaSelectorToCss(selector)}`),
              node.block,
            )
          : undefined
      if (editor && list && item) {
        generated.add(editor)
        list.insert(list.createItem(editor), item.next)
      }
      // A theme's values for every page also reach the layers the editor lays over a page and
      // what shows its content elsewhere, as a folder theme's do (THM-025). Editor-only. The
      // nearest theme's hold: a layer inside another theme's preview is not this theme's.
      if (
        kind === 'theme' &&
        layout === undefined &&
        list &&
        item &&
        selectors.some((selector) => pageSelector(selector) && selector.classes.length === 0)
      ) {
        const values = node.block.children.filter(
          (child) =>
            child.type === 'Declaration' &&
            child.property.startsWith('--') &&
            !child.property.startsWith('--page-'),
        )
        if (!values.isEmpty) {
          const mirror: csstree.Rule = {
            type: 'Rule',
            prelude: csstree.parse(
              `:where([data-deck-theme="${scope}"] :is(.slide-layer, .slide-tokens):not([data-deck-theme]:not([data-deck-theme="${scope}"]) *))${PAGE_WEIGHT}`,
              { context: 'selectorList' },
            ) as csstree.SelectorList,
            block: { type: 'Block', children: values.map((child) => csstree.clone(child)) },
          }
          generated.add(mirror)
          list.insert(list.createItem(mirror), item.next)
        }
      }
    },
  })
  function scoped(selectors: KomaStyleSelector[], layout: string | undefined): string {
    const onLayout =
      layout === undefined
        ? ''
        : `[data-page-layout="${layout.replaceAll('\\', '\\\\').replaceAll('"', '\\"')}"]`
    return selectors
      .map((selector) =>
        selector.tag === PAGE_NUMBER
          ? `${root}${onLayout} :where(.page-counter)${layout === undefined ? '' : PAGE_WEIGHT}${PAGE_WEIGHT}${PAGE_WEIGHT}`
          : isPageBand(selector.tag)
            ? `${root}${onLayout}${layout === undefined ? '' : PAGE_WEIGHT}${PAGE_WEIGHT}${PAGE_WEIGHT}>.${PAGE_BANDS[selector.tag]}`
            : selector.tag === 'page'
              ? `${root}${selector.classes[0] ? `.${csstree.ident.encode(selector.classes[0])}` : ''}${
                  layout === undefined ? '' : `${onLayout}${PAGE_WEIGHT}`
                }${PAGE_WEIGHT}`
              : layout === undefined
                ? `${root} ${komaSelectorToCss(selector)}`
                : // Every element on the layout's pages, at any depth, as the page itself is selected.
                  `${root}${onLayout} ${komaSelectorToCss(selector, true)}`,
      )
      .join(',')
  }
  // A layout's rules stand in its place, each already limited to that layout's pages.
  csstree.walk(sheet, {
    visit: 'Atrule',
    enter(node, item, list) {
      if (!node.block || !list || !layouts.has(node.block)) return
      list.replace(item, node.block.children)
    },
  })
  // A theme keeps the rules it may use, as a browser keeps the rules it reads (THM-005); a page's
  // or document's sheet with a problem is not applied.
  return {
    css: problems.length && kind !== 'theme' ? '' : csstree.generate(sheet),
    problems,
    issues: issues.sort((a, b) => (a.offset ?? -1) - (b.offset ?? -1)),
  }
}
