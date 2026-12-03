/** Isolate checked animation names per slide without copying styles for every element. */
import * as css from 'css-tree'
import type { Slide } from '../../core/model/deck'
import { compileKomaStyle } from '../../core/model/koma-style'
import { inThemeLayer } from '../styles/theme-layer'

export type AnimationTheme = {
  text: string
  scope: string
  assets: ReadonlyMap<string, string>
  localOnly?: boolean
}
export type AnimationSheet = {
  css: string
  bases: string[]
  adopted: WeakMap<Document, CSSStyleSheet>
}
export type AnimationPlan = {
  theme: AnimationTheme
  themeBase: string
  sheets: ReadonlyMap<object, AnimationSheet>
}
export function prepareAnimationPlan(
  theme: AnimationTheme,
  slides: readonly { slide: Slide; scope: string }[],
  previous?: AnimationPlan,
): { plan?: AnimationPlan; problems: string[] } {
  if (!slides.length) return { problems: ['No pages to validate'] }
  const sheets = new Map<object, AnimationSheet>()
  const shared = new Map<string, WeakMap<Document, CSSStyleSheet>>()
  if (previous?.theme === theme)
    for (const sheet of previous.sheets.values()) shared.set(sheet.css, sheet.adopted)
  let themeBase: string | undefined
  for (const [index, { slide, scope }] of slides.entries()) {
    const cached = previous?.theme === theme ? previous.sheets.get(slide.content) : undefined
    if (cached) {
      themeBase ??= previous?.themeBase
      sheets.set(slide.content, cached)
      continue
    }
    const result = compileAnimationSheets([
      { ...theme, kind: 'theme', label: 'Theme CSS' },
      {
        text: slide.css?.document ?? '',
        kind: 'slide',
        scope,
        label: 'Document CSS',
        themeLayer: !!slide.css?.themeLayer,
      },
      { text: slide.css?.page ?? '', kind: 'slide', scope, label: `Page ${index + 1} CSS` },
    ])
    if (result.problems.length || !result.bases) return { problems: result.problems }
    themeBase ??= result.bases[0] ?? ''
    const adopted = shared.get(result.css) ?? new WeakMap<Document, CSSStyleSheet>()
    shared.set(result.css, adopted)
    sheets.set(slide.content, { css: result.css, bases: result.bases.slice(1), adopted })
  }
  return { plan: { theme, themeBase: themeBase ?? '', sheets }, problems: [] }
}

/** Keep existing roots and their slot in place: removing a slot can disrupt an active editor. */
const OWNED_SHEET = Symbol('koma animation stylesheet')
const ownedRoots = new WeakSet<ShadowRoot>()
const reportedProblems = new WeakMap<HTMLElement, string>()

function reportAnimationProblem(section: HTMLElement, problem?: string) {
  if (reportedProblems.get(section) === problem) return
  if (problem) reportedProblems.set(section, problem)
  else reportedProblems.delete(section)
  const view = section.ownerDocument.defaultView
  if (view)
    view.dispatchEvent(
      new view.CustomEvent('koma-animation-problem', { detail: { section, problem } }),
    )
}
type OwnedRoot = ShadowRoot & { [OWNED_SHEET]?: CSSStyleSheet }

export function applyAnimationSheet(section: HTMLElement, result: AnimationSheet | undefined) {
  const hosts = [
    section,
    ...section.querySelectorAll<HTMLElement>('.koma[data-tag], .koma[data-from], .page-counter'),
  ]
  if (result && hosts.some((host) => host.shadowRoot && !ownedRoots.has(host.shadowRoot))) {
    reportAnimationProblem(section, 'Animation isolation cannot use an existing shadow root.')
    return
  }
  const roots: OwnedRoot[] = []
  for (const host of hosts) {
    if (!result && (!host.shadowRoot || !ownedRoots.has(host.shadowRoot))) continue
    let root: OwnedRoot
    try {
      root = (host.shadowRoot ?? host.attachShadow({ mode: 'open' })) as OwnedRoot
    } catch {
      reportAnimationProblem(section, 'Animation isolation cannot use an existing shadow root.')
      return
    }
    ownedRoots.add(root)
    if (result && !root.querySelector('slot[data-animation-sheet]')) {
      const slot = section.ownerDocument.createElement('slot')
      slot.dataset.animationSheet = ''
      root.append(slot)
    }
    roots.push(root)
  }
  for (const root of roots) {
    let style = root.querySelector<HTMLStyleElement>('style[data-animation-sheet]')
    let shared: CSSStyleSheet | undefined
    if (result && 'adoptedStyleSheets' in root) {
      const doc = section.ownerDocument
      const Constructor = doc.defaultView?.CSSStyleSheet
      if (Constructor) {
        try {
          shared = result.adopted.get(doc)
          if (!shared) {
            shared = new Constructor()
            shared.replaceSync(result.css)
            result.adopted.set(doc, shared)
          }
        } catch {
          shared = undefined
        }
      }
    }
    const previous = root[OWNED_SHEET]
    if (previous !== shared) {
      try {
        root.adoptedStyleSheets = root.adoptedStyleSheets.filter((sheet) => sheet !== previous)
        if (shared) root.adoptedStyleSheets = [...root.adoptedStyleSheets, shared]
        if (shared) root[OWNED_SHEET] = shared
        else delete root[OWNED_SHEET]
      } catch {
        if (previous) {
          reportAnimationProblem(
            section,
            'Animation isolation could not replace an existing stylesheet.',
          )
          return
        }
        shared = undefined
      }
    }
    if (result && !shared && !style) {
      style = section.ownerDocument.createElement('style')
      style.dataset.animationSheet = ''
      root.prepend(style)
    }
    if (style && style.textContent !== (shared ? '' : (result?.css ?? '')))
      style.textContent = shared ? '' : (result?.css ?? '')
  }
  reportAnimationProblem(section)
}

/** Clear diagnostics when the drawing which produced them is disposed. */
export function clearAnimationProblem(section: HTMLElement) {
  reportAnimationProblem(section)
}

export function compileAnimationSheets(
  sources: readonly {
    text: string
    kind: 'theme' | 'slide'
    scope: string
    assets?: ReadonlyMap<string, string>
    localOnly?: boolean
    label?: string
    /** A theme document's own CSS, drawn in the theme layer like a theme's (THM-021). */
    themeLayer?: boolean
  }[],
) {
  const problems: string[] = []
  const sheets = sources.map(({ text, kind, scope, assets, localOnly, label, themeLayer }) => {
    const compiled = compileKomaStyle(text, scope, kind, {
      scopedKeyframes: true,
      localOnly: localOnly ?? true,
      resolve: (path) => assets?.get(path),
    })
    problems.push(...compiled.problems.map((problem) => (label ? `${label}: ${problem}` : problem)))
    return { ...compiled, kind, scope, label, themeLayer }
  })
  if (problems.length) return { css: '', problems }
  const extract = (nodes: css.List<css.CssNode>, root: string, label?: string): string => {
    const report = (problem: string) => problems.push(label ? `${label}: ${problem}` : problem)
    const out: string[] = []
    nodes.forEach((node) => {
      if (node.type === 'Atrule') {
        const name = css.ident.decode(node.name).toLowerCase()
        if (/^(?:-webkit-)?keyframes$/.test(name)) out.push(css.generate(node))
        else if ((name === 'media' || name === 'supports') && node.block) {
          const content = extract(node.block.children, root, label)
          if (content)
            out.push(`@${node.name} ${node.prelude ? css.generate(node.prelude) : ''}{${content}}`)
        }
        return
      }
      if (node.type !== 'Rule' || node.prelude.type !== 'SelectorList') {
        report('Unrecognized checked rule')
        return
      }
      const declarations: string[] = []
      node.block.children.forEach((declaration) => {
        if (
          declaration.type === 'Declaration' &&
          css.ident.decode(declaration.property).toLowerCase() === 'all'
        )
          report('The all shorthand needs animation cascade handling')
        if (
          declaration.type === 'Declaration' &&
          /^(?:-webkit-)?animation(?:-|$)/i.test(css.ident.decode(declaration.property))
        )
          declarations.push(css.generate(declaration))
      })
      if (!declarations.length) return
      const selectors: string[] = []
      node.prelude.children.forEach((selector) => {
        const compiled = css.generate(selector)
        if (!compiled.startsWith(root)) {
          report(`Unexpected checked selector: ${compiled}`)
          return
        }
        const tail = compiled.slice(root.length)
        if (tail.startsWith(' ')) selectors.push(`:host(${tail.trim()})`)
        else selectors.push(`:host(:where(.slide)${tail})`)
      })
      if (selectors.length) out.push(`${selectors.join(',')}{${declarations.join(';')}}`)
    })
    return out.join('\n')
  }
  const output = sheets.map(({ css: checked, kind, scope, label, themeLayer }) => {
    const root =
      kind === 'theme'
        ? `:where([data-deck-theme="${scope}"] .slide)`
        : `:where(.slide[data-koma-css="${scope}"])`
    const sheet = css.parse(checked)
    const rules = sheet.type === 'StyleSheet' ? extract(sheet.children, root, label) : ''
    // The theme's animations sit below the deck's, as its other rules do (THM-021).
    return kind === 'theme' || themeLayer ? inThemeLayer(rules) : rules
  })
  const bases = sheets.map(({ css: checked, kind, themeLayer }) => {
    const sheet = css.parse(checked)
    css.walk(sheet, {
      visit: 'Atrule',
      enter(node, item, list) {
        if (/^(?:-webkit-)?keyframes$/i.test(css.ident.decode(node.name))) list?.remove(item)
      },
    })
    css.walk(sheet, {
      visit: 'Declaration',
      enter(node, item, list) {
        if (/^(?:-webkit-)?animation(?:-|$)/i.test(css.ident.decode(node.property)))
          list?.remove(item)
      },
    })
    // The theme's base is put in the layer where it is installed; a theme document's is here.
    return kind === 'slide' && themeLayer ? inThemeLayer(css.generate(sheet)) : css.generate(sheet)
  })
  return { css: problems.length ? '' : output.join('\n'), bases, problems }
}
