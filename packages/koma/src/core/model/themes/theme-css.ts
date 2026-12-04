/**
 * Checking a theme's CSS before it is used (THM-005): a theme the deck did
 * not come with is someone else's code, so its rules are kept inside the
 * slides of a deck that names it, and it may load only what is in its own
 * folder, and fonts from the web. What is left out is reported, so the
 * theme's author can see why.
 */
import * as csstree from 'css-tree'
import { parseKomaCss } from '../../lang/css/css-syntax'
import { localRoleProperty } from '../../lang/css/role-colours'
import { editorInlineSelector, editorTextRule } from './editor-text-look'

export interface CheckedTheme {
  /** The theme's CSS, with every rule scoped to its slides and nothing it may not load. */
  css: string
  problems: string[]
}

/** The at-rules a theme may use; the others are left out. */
const AT_RULES = new Set(['media', 'supports', 'font-face', 'keyframes', '-webkit-keyframes'])

/** Functions that read a plain string as an image's URL. */
const IMAGE_FUNCTIONS = new Set(['image-set', '-webkit-image-set', 'image', 'cross-fade'])

/** Properties that run code in some browsers. */
const FORBIDDEN_PROPERTIES = new Set(['behavior', '-moz-binding'])

/** Exact scope classes; escaped punctuation must not be mistaken for a root boundary. */
const SLIDE_ROOTS = new Set(['slide'])
// Mirror containers are application UI; validated theme-data tokens style them separately.
const EDITOR_MIRRORS = new Set(['slide-layer', 'slide-tokens'])
const startsAtRoot = (selector: csstree.Selector) => {
  const first = selector.children.first
  return first?.type === 'ClassSelector' && SLIDE_ROOTS.has(csstree.ident.decode(first.name))
}

/** Combinators inside :is/:has/attributes do not move the outer selector's subject. */
function leavesRoot(selector: csstree.Selector): boolean {
  const first = selector.children.first
  if (first?.type === 'Combinator') return true
  if (
    csstree.find(
      selector,
      (node) =>
        node.type === 'Raw' ||
        node.type === 'NestingSelector' ||
        (node.type === 'Combinator' && ![' ', '>', '+', '~'].includes(node.name)),
    )
  )
    return true
  if (!startsAtRoot(selector)) return false
  let inside = false
  let escaped = false
  selector.children.forEach((node) => {
    if (node.type !== 'Combinator') return
    if (node.name === ' ' || node.name === '>') inside = true
    else if (!inside) escaped = true
  })
  return escaped
}

const isAppSelector = (selector: csstree.CssNode) =>
  csstree.find(
    selector,
    (node) =>
      (node.type === 'TypeSelector' && ['html', 'body'].includes(node.name.toLowerCase())) ||
      (node.type === 'PseudoClassSelector' && node.name.toLowerCase() === 'root') ||
      (node.type === 'ClassSelector' && EDITOR_MIRRORS.has(csstree.ident.decode(node.name))),
  ) !== null

/**
 * Whether a theme may load `url`: a path inside its folder, data in the URL
 * itself, or, for a font, a web address.
 */
function allowedUrl(url: string, inFontFace: boolean, localOnly = false): boolean {
  const value = url.trim()
  if (/^data:(?:image|font|application\/font)/i.test(value)) return true
  if (/^https:\/\//i.test(value)) return inFontFace && !localOnly
  if (/^[a-z][a-z0-9+.-]*:/i.test(value) || value.startsWith('/') || value.startsWith('\\')) {
    return false
  }
  return !value.split(/[/\\]/).includes('..')
}

/** A path inside the theme folder, rather than data in the URL or a web address. */
const isFolderPath = (url: string) => !/^(?:data:|https:)/i.test(url.trim())

/**
 * `css` as theme `name` may use it: every selector kept inside the slides of
 * a deck whose theme is `name`, rules for the app's own page left out, and
 * only resources from the theme's folder, or fonts from the web. With
 * `resolve`, the folder's files become their local URLs.
 */
export function checkThemeCss(
  css: string,
  name: string,
  options: {
    /** The local URL of a file in the theme folder, by its path there; undefined if there is none. */
    resolve?: (path: string) => string | undefined
    /** Host policy: no remote theme requests, including web fonts. */
    localOnly?: boolean
  } = {},
): CheckedTheme {
  if (!/^[a-z0-9][a-z0-9-]*$/i.test(name)) throw new Error(`"${name}" is not a theme name`)
  const problems: string[] = []
  const sheet = parseKomaCss(css, {
    parseCustomProperty: true,
    onParseError: (error) => problems.push(`could not read: ${error.message}`),
  })
  dropAtRules(sheet, problems)
  const inline: InlineRule[] = []
  const roots = scopeRules(sheet, `[data-deck-theme="${name}"]`, problems, inline)
  checkThemeDeclarations(
    sheet,
    options.resolve,
    (problem) => problems.push(problem),
    options.localOnly,
  )
  mirrorSlideValues(roots)
  mirrorInlineLooks(inline)
  mirrorRoleDeclarations(sheet)
  return { css: csstree.generate(sheet), problems }
}

/**
 * A foreground is valid for a role at its own scope. Mark the winning declarations with the
 * same selector and priority, so drawing can tell a new role from an inherited foreground.
 */
export function mirrorRoleDeclarations(sheet: csstree.CssNode) {
  csstree.walk(sheet, {
    visit: 'Declaration',
    enter(node, item, list) {
      const name = localRoleProperty(csstree.ident.decode(node.property))
      if (!name || !list) return
      const marker = csstree.parse(`${name}:1${node.important ? '!important' : ''}`, {
        context: 'declaration',
      })
      list.insert(list.createItem(marker), item.next)
    },
  })
}

/** Leaves out `@import` and every at-rule a theme may not use. */
function dropAtRules(sheet: csstree.CssNode, problems: string[]) {
  csstree.walk(sheet, {
    visit: 'Atrule',
    enter(node, item, list) {
      const at = node.name.toLowerCase()
      if (at === 'import') {
        problems.push('@import is not followed: a theme is one CSS file')
        list?.remove(item)
      } else if (!AT_RULES.has(at)) {
        problems.push(`@${node.name} is not allowed in a theme`)
        list?.remove(item)
      }
    },
  })
}

/** The page's kind, which the editor's layer carries as the slide does (PAGE-004). */
const LAYER_ATTRIBUTES = new Set(['data-document-type'])

/**
 * The editor's layers that take the values of `selector`, already scoped: the slide alone gives
 * them to the layer laid over it and to what shows its content elsewhere; the slide with only what
 * the layer also carries (its page's kind) to the layer with the same; any other qualifier (a
 * language, a class, a layout) is the slide's alone.
 */
function editorLayers(selector: csstree.Selector, prefix: string): string[] {
  const nodes = selector.children.toArray()
  const at = nodes.findIndex(
    (node) => node.type === 'ClassSelector' && SLIDE_ROOTS.has(csstree.ident.decode(node.name)),
  )
  const qualifiers = nodes.slice(at + 1)
  const before = nodes.slice(0, at)
  // `prefix .slide…`: the scope, a space, then the slide's own compound and nothing after it.
  if (at < 0 || before.at(-1)?.type !== 'Combinator') return []
  if (
    !qualifiers.every(
      (node) =>
        node.type === 'AttributeSelector' &&
        LAYER_ATTRIBUTES.has(csstree.generate(node.name).toLowerCase()),
    )
  )
    return []
  const own = qualifiers.map((node) => csstree.generate(node)).join('')
  // The nearest theme's values hold: a layer inside another theme's preview is not this theme's.
  const nearest = `:not([data-deck-theme]:not(${prefix}) *)`
  return own
    ? [`${prefix} .slide-layer${own}${nearest}`]
    : [`${prefix} .slide-layer${nearest}`, `${prefix} .slide-tokens${nearest}`]
}

/** A scoped rule for the slide itself, where it stands in its list. */
interface SlideRule {
  node: csstree.Rule
  /** The editor's layers that take its values, as selectors. */
  layers: string[]
  item: csstree.ListItem<csstree.CssNode>
  list: csstree.List<csstree.CssNode>
}

/**
 * The slide's own values reach the layers laid over a slide and what shows its content elsewhere,
 * as the plain theme's do (slide.css); what draws the slide stays on it. After the declarations
 * are checked, so each is checked and said once.
 */
function mirrorSlideValues(roots: readonly SlideRule[]) {
  for (const { node, layers, item, list } of roots) {
    const values = node.block.children.filter(
      (child) => child.type === 'Declaration' && child.property.startsWith('--'),
    )
    if (values.isEmpty) continue
    const mirror: csstree.Rule = {
      type: 'Rule',
      prelude: csstree.parse(layers.join(','), {
        context: 'selectorList',
      }) as csstree.SelectorList,
      block: { type: 'Block', children: values.map((child) => csstree.clone(child)) },
    }
    if (item.next) list.insertData(mirror, item.next)
    else list.appendData(mirror)
  }
}

/** A scoped rule for marked-up words, with the editor's selectors for the same words. */
interface InlineRule {
  node: csstree.Rule
  selectors: string[]
  item: csstree.ListItem<csstree.CssNode>
  list: csstree.List<csstree.CssNode>
}

/**
 * The words' look on a slide also reaches the in-place editor over it, which draws them outside
 * the slide (BOX-011). After the declarations are checked, so each is checked and said once.
 */
function mirrorInlineLooks(rules: readonly InlineRule[]) {
  for (const { node, selectors, item, list } of rules) {
    const mirror = editorTextRule(selectors, node.block)
    if (!mirror) continue
    if (item.next) list.insertData(mirror, item.next)
    else list.appendData(mirror)
  }
}

/** Puts every selector under `prefix`, inside the slides, and leaves out those for the app's page. */
function scopeRules(
  sheet: csstree.CssNode,
  prefix: string,
  problems: string[],
  inline: InlineRule[] = [],
): SlideRule[] {
  const roots: SlideRule[] = []
  csstree.walk(sheet, {
    visit: 'Rule',
    enter(node, item, list) {
      // Keyframes name stages of an animation, not elements.
      if (this.atrule && /keyframes$/i.test(this.atrule.name)) return
      if (node.prelude.type !== 'SelectorList') {
        problems.push('Unparsed selector is not part of a slide')
        list?.remove(item)
        return
      }
      const kept: string[] = []
      node.prelude.children.forEach((selector) => {
        if (selector.type !== 'Selector') {
          problems.push('Unparsed selector is not part of a slide')
          return
        }
        const text = csstree.generate(selector)
        if (isAppSelector(selector) || leavesRoot(selector)) {
          problems.push(`"${text}" is not part of a slide`)
          return
        }
        kept.push(startsAtRoot(selector) ? `${prefix} ${text}` : `${prefix} .slide ${text}`)
      })
      if (kept.length === 0) {
        list?.remove(item)
        return
      }
      node.prelude = csstree.parse(kept.join(','), {
        context: 'selectorList',
      }) as csstree.SelectorList
      const layers = node.prelude.children
        .toArray()
        .flatMap((selector) => (selector.type === 'Selector' ? editorLayers(selector, prefix) : []))
      if (layers.length && list && item) roots.push({ node, layers, item, list })
      const editor = node.prelude.children.toArray().flatMap((selector) => {
        const mirrored = selector.type === 'Selector' && editorInlineSelector(selector)
        return mirrored ? [mirrored] : []
      })
      if (editor.length && list && item) inline.push({ node, selectors: editor, item, list })
    },
  })
  return roots
}

/**
 * Leaves out properties that run code and declarations that load from
 * outside the theme folder; with `resolve`, the folder's files become
 * their local URLs.
 */
export function checkThemeDeclarations(
  sheet: csstree.CssNode,
  resolve: ((path: string) => string | undefined) | undefined,
  report: (problem: string, declaration: csstree.Declaration, load?: true) => void,
  localOnly = false,
) {
  csstree.walk(sheet, {
    visit: 'Declaration',
    enter(node, item, list) {
      if (FORBIDDEN_PROPERTIES.has(node.property.toLowerCase())) {
        report(`${node.property} is not allowed in a theme`, node)
        list?.remove(item)
        return
      }
      readRawValue(node)
      const loads = loadsOf(node)
      const inFontFace = this.atrule?.name.toLowerCase() === 'font-face'
      const outside = loads.find((url) => !resolveLoad(url, inFontFace, resolve, localOnly))
      if (outside) {
        report(`${outside.value} is outside the theme folder`, node, true)
        list?.remove(item)
        return
      }
      // Whatever could not be read as a value may not hide a URL either.
      if (
        loads.length === 0 &&
        /url\(|image-set|image\(|cross-fade/i.test(csstree.generate(node.value))
      ) {
        report(`${node.property} holds a URL that cannot be checked`, node, true)
        list?.remove(item)
      }
    },
  })
}

/** A custom property's value is kept as text; read it as a value, where it can be, so its URLs are seen. */
function readRawValue(node: csstree.Declaration) {
  if (node.value.type !== 'Raw') return
  try {
    const value = csstree.parse(node.value.value, { context: 'value', parseCustomProperty: true })
    if (value.type === 'Value') node.value = value
  } catch {
    // Left as text; checkDeclarations still finds a URL in it.
  }
}

/** What a declaration loads: its url()s, and the strings image functions read as URLs. */
export function loadsOf(node: csstree.Declaration): (csstree.Url | csstree.StringNode)[] {
  const loads: (csstree.Url | csstree.StringNode)[] = []
  const functions: string[] = []
  csstree.walk(node, {
    enter(child: csstree.CssNode) {
      if (child.type === 'Function') functions.push(csstree.ident.decode(child.name).toLowerCase())
      if (child.type === 'Url') loads.push(child)
      else if (
        child.type === 'String' &&
        functions.some((name) => IMAGE_FUNCTIONS.has(name) || name === 'url')
      ) {
        loads.push(child)
      }
    },
    leave(child: csstree.CssNode) {
      if (child.type === 'Function') functions.pop()
    },
  })
  return loads
}

/**
 * Whether a theme may load `url`; a file of the theme's folder becomes its
 * local URL, and one the folder lacks is outside it.
 */
function resolveLoad(
  url: csstree.Url | csstree.StringNode,
  inFontFace: boolean,
  resolve: ((path: string) => string | undefined) | undefined,
  localOnly = false,
): boolean {
  if (!allowedUrl(url.value, inFontFace, localOnly)) return false
  if (!resolve || !isFolderPath(url.value)) return true
  const local = resolve(url.value.trim().replace(/^\.\//, ''))
  if (!local) return false
  url.value = local
  return true
}
