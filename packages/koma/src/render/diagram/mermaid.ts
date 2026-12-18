/**
 * Mermaid diagrams (DGM-001, DGM-003, DGM-004, ADR-0011): drawn in Mermaid's
 * strictest setting, coloured from the slide theme, with the look its style
 * sheet decides moved onto each element, and sized in ems.
 */
import DOMPurify from 'dompurify'

type Mermaid = typeof import('mermaid')['default']
let mermaid: Promise<Mermaid> | undefined

/**
 * Mermaid in its strictest setting: no scripts, no click actions, labels as
 * SVG text (DGM-003). Its colours and type are the slide theme's (DGM-004):
 * in the classic look, without the `neo` look's drop shadows and gradient
 * borders, every line is one solid colour and one width.
 */
function loadMermaid(): Promise<Mermaid> {
  mermaid ??= import('mermaid').then(({ default: library }) => {
    const theme = slideTheme()
    library.initialize({
      startOnLoad: false,
      securityLevel: 'strict',
      htmlLabels: false,
      suppressErrorRendering: true,
      theme: 'base',
      look: 'classic',
      themeVariables: {
        background: theme.background,
        fontFamily: theme.font,
        primaryColor: theme.fill,
        primaryTextColor: theme.color,
        primaryBorderColor: theme.color,
        secondaryColor: theme.fill,
        tertiaryColor: theme.background,
        tertiaryBorderColor: theme.color,
        lineColor: theme.color,
        textColor: theme.color,
        nodeBorder: theme.color,
        useGradient: false,
        strokeWidth: LINE_WIDTH,
        clusterBkg: theme.background,
        clusterBorder: theme.color,
        edgeLabelBackground: theme.background,
      },
      // An edge's label sits on the slide's background, not half over its line,
      // and a sequence diagram's half arrowheads, drawn black, take the lines' colour.
      themeCSS: [
        '.edgeLabel rect { opacity: 1; }',
        `[id$="ArrowHead"] path[stroke="black"] { stroke: ${theme.color}; }`,
      ].join('\n'),
    })
    return library
  })
  return mermaid
}

/**
 * The slide theme's colours and type, as a slide resolves them. They come
 * from resolved slide styles, so the app's light or dark look never reaches a
 * diagram (UI-004).
 */
function slideTheme() {
  const slide = document.createElement('section')
  slide.className = 'slide'
  slide.style.cssText = 'position: fixed; left: -100000px; top: 0;'
  const code = document.createElement('pre')
  slide.append(code)
  document.body.append(slide)
  try {
    const style = getComputedStyle(slide)
    return {
      background: style.backgroundColor,
      color: style.color,
      fill: getComputedStyle(code).backgroundColor,
      font: style.fontFamily,
    }
  } finally {
    slide.remove()
  }
}

export async function drawMermaid(source: string, id: string): Promise<string> {
  const library = await loadMermaid()
  const { svg } = await library.render(id, source)
  return inEms(withInlineStyles(svg), MERMAID_TYPE)
}

/** The width, in Mermaid's pixels, of a node's border and of an edge alike. */
const LINE_WIDTH = 1.5

/** The size of Mermaid's text, in pixels, that it lays a diagram out for. */
const MERMAID_TYPE = 16

/**
 * `svg` as wide in ems as it was drawn in pixels over `type`, so its text is
 * as large as the slide's (DGM-001), but never wider than its block.
 */
const inEms = (svg: string, type: number) =>
  svg.replace(/^<svg [^>]*>/, (tag) =>
    tag
      .replace(/\swidth="[^"]*"/, '')
      .replace(
        /max-width:\s*([\d.]+)px/,
        (_, width: string) => `width: ${Number(width) / type}em; max-width: 100%`,
      ),
  )

/** What an SVG's style sheet may decide about its look, and is kept inline instead. */
const LOOK = [
  'fill',
  'fill-opacity',
  'stroke',
  'stroke-width',
  'stroke-dasharray',
  'stroke-opacity',
  'font-family',
  'font-size',
  'font-weight',
  'font-style',
  'text-anchor',
]

/**
 * `svg` with what its own `<style>` decides written on each element, and the
 * style sheet gone. The sheet is applied inside a shadow root, so it never
 * touches the page, and only after scripts are taken out.
 */
function withInlineStyles(svg: string): string {
  const host = document.createElement('div')
  host.style.cssText = 'position: fixed; left: -100000px; top: 0;'
  const shadow = host.attachShadow({ mode: 'open' })
  shadow.innerHTML = DOMPurify.sanitize(svg, {
    USE_PROFILES: { svg: true, svgFilters: true },
    ADD_TAGS: ['style'],
  })
  document.body.append(host)
  try {
    const root = shadow.querySelector('svg')
    if (!root) return ''
    for (const element of [root, ...root.querySelectorAll<SVGElement>('*')]) {
      if (element.closest('style')) continue
      const look = getComputedStyle(element)
      const parent = element === root ? undefined : getComputedStyle(element.parentElement ?? root)
      for (const name of LOOK) {
        // The root's type size is the slide's, which its width in ems is set from;
        // the drawing's own type size goes on each of the root's children instead.
        const sized = name === 'font-size'
        if (sized && element === root) continue
        const value = look.getPropertyValue(name)
        const above = sized && element.parentNode === root ? undefined : parent
        // Inherited values come from the parent's own inline style.
        if (value && value !== above?.getPropertyValue(name)) element.style.setProperty(name, value)
      }
      if (look.opacity !== '1') element.style.setProperty('opacity', look.opacity)
    }
    for (const sheet of root.querySelectorAll('style')) sheet.remove()
    return root.outerHTML
  } finally {
    host.remove()
  }
}
