import { type ColourRole, onRole, type Rgb, WHITE } from '../../core/lang/css/role-colours'

const PAPER_DRAWINGS =
  '.tint, .bar, .accent, mark, [data-koma-classes~="mark"], [data-tag="callout"], [data-tag="chart"]'

const ROLE_DRAWINGS = ':is(.box, .koma).fill, .koma-span[data-koma-classes~="tag"]'

/** Read the rendered sRGB colour and composite transparent paints over the page. */
export function colourChannels(value: string, behind: Rgb = WHITE): Rgb | undefined {
  const hex = /^#([0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/iu.exec(value.trim())?.[1]
  if (hex) {
    const digits = hex.length <= 4 ? [...hex].map((part) => part + part).join('') : hex
    return composite(
      [0, 2, 4, 6].map((at) => Number.parseInt(digits.slice(at, at + 2), 16)),
      behind,
      255,
    )
  }
  const rgb = /^rgba?\((.*)\)$/u.exec(value)?.[1]
  if (rgb) {
    const values = rgb.split(/[\s,/]+/u).filter(Boolean)
    return composite(
      values.map((part, index) => {
        if (part.endsWith('%')) return (Number.parseFloat(part) / 100) * (index < 3 ? 255 : 1)
        return Number(part)
      }),
      behind,
      1,
    )
  }
  const srgb = /^color\(srgb\s+(.*)\)$/u.exec(value)?.[1]
  if (srgb) {
    const values = srgb
      .split(/[\s/]+/u)
      .filter(Boolean)
      .map(Number)
    return composite(
      values.map((channel, index) => (index < 3 ? channel * 255 : channel)),
      behind,
      1,
    )
  }
  return undefined
}

function composite(values: number[], behind: Rgb, alphaScale: number): Rgb | undefined {
  const [r, g, b, a] = values
  if (r === undefined || g === undefined || b === undefined || ![r, g, b].every(Number.isFinite))
    return undefined
  const opacity = a === undefined || !Number.isFinite(a) ? 1 : a / alphaScale
  return [
    r * opacity + behind[0] * (1 - opacity),
    g * opacity + behind[1] * (1 - opacity),
    b * opacity + behind[2] * (1 - opacity),
  ]
}

const scratch = new WeakMap<Document, CanvasRenderingContext2D>()

/** Read CSS colours outside the usual sRGB serialization through the browser's own conversion. */
export function browserColour(value: string, doc: Document, behind: Rgb = WHITE): Rgb | undefined {
  const text = value.trim()
  if (
    !text ||
    typeof CanvasRenderingContext2D === 'undefined' ||
    typeof CSS === 'undefined' ||
    !CSS.supports('color', text)
  )
    return undefined
  let context = scratch.get(doc)
  if (!context) {
    const canvas = doc.createElement('canvas')
    canvas.width = 1
    canvas.height = 1
    context = canvas.getContext('2d', { willReadFrequently: true }) ?? undefined
    if (!context) return undefined
    scratch.set(doc, context)
  }
  context.clearRect(0, 0, 1, 1)
  context.fillStyle = 'transparent'
  context.fillStyle = text
  context.fillRect(0, 0, 1, 1)
  const pixel = context.getImageData(0, 0, 1, 1).data
  return pixel[3] ? composite([...pixel], behind, 255) : undefined
}

export function paletteReader(page: HTMLElement) {
  const cache = new Map<string, Rgb | undefined>()
  return (value: string, background: Rgb) => {
    const text = value.trim()
    const direct = colourChannels(text, background)
    if (direct) return direct
    const key = `${text}|${background.join(',')}`
    if (!cache.has(key)) cache.set(key, browserColour(text, page.ownerDocument, background))
    return cache.get(key)
  }
}

const roleOn = (drawing: HTMLElement): ColourRole =>
  drawing.matches('.shape.secondary:not(.muted)') ? 'secondary' : 'primary'

function paintedRole(style: CSSStyleDeclaration, role: ColourRole): string {
  return (
    (role === 'secondary' && style.getPropertyValue('--koma-secondary').trim()) ||
    style.getPropertyValue('--koma-primary').trim()
  )
}

function explicitInk(
  drawing: HTMLElement,
  page: HTMLElement,
  role: ColourRole,
  styleOf: (element: HTMLElement) => CSSStyleDeclaration,
): string | undefined {
  for (let element: HTMLElement | null = drawing; element; element = element.parentElement) {
    const style = styleOf(element)
    if (style.getPropertyValue(`--_koma-on-${role}-local`).trim() === '1') {
      const value = style.getPropertyValue(`--koma-on-${role}`).trim()
      if (value) return value
    }
    if (element === page && role === 'primary') {
      const old = style.getPropertyValue('--koma-on-accent').trim()
      if (old) return old
    }
    if (element === page || style.getPropertyValue(`--_koma-${role}-local`).trim() === '1') break
  }
  return undefined
}

/** Apply automatic foregrounds on drawings that use them (THM-027), using the page's body ink. */
export function drawRoleColours(root: ParentNode) {
  // Non-browser renderers do not have the CSS cascade or the drawing used to resolve colours.
  if (typeof CSS === 'undefined' || typeof CSS.registerProperty !== 'function') return
  const pages =
    root instanceof HTMLElement && root.matches('.slide')
      ? [root]
      : [...root.querySelectorAll<HTMLElement>('.slide')]
  for (const page of pages) {
    const drawings = page.querySelectorAll<HTMLElement>(ROLE_DRAWINGS)
    if (!drawings.length && !page.querySelector(PAPER_DRAWINGS)) continue
    const styleCache = new Map<HTMLElement, CSSStyleDeclaration>()
    const styleOf = (element: HTMLElement) => {
      const known = styleCache.get(element) ?? getComputedStyle(element)
      styleCache.set(element, known)
      return known
    }
    const read = paletteReader(page)
    const pageStyle = styleOf(page)
    const paper = read(pageStyle.backgroundColor, WHITE) ?? WHITE
    const body = read(pageStyle.color, paper)
    const paperColour = `rgb(${paper.join(' ')})`
    if (page.style.getPropertyValue('--_koma-role-paper') !== paperColour)
      page.style.setProperty('--_koma-role-paper', paperColour)
    if (!body || !drawings.length) continue
    // Separate reads from DOM writes so numerous filled boxes do not each force style recalculation.
    const colours = [...drawings].map((drawing) => {
      const style = styleOf(drawing)
      const role = roleOn(drawing)
      const ownFill = drawing.style.getPropertyValue('--_koma-box-own-fill') === '1'
      const ink = ownFill ? undefined : explicitInk(drawing, page, role, styleOf)
      const roleColour = paintedRole(style, role)
      const fill = read(ownFill ? style.backgroundColor : roleColour, paper)
      const white = !fill || (ownFill ? onRole(fill, WHITE).ratio >= 4.5 : onRole(fill, body).white)
      const chosen = ink ?? (white ? '#ffffff' : pageStyle.color)
      return { drawing, role, chosen, ownFill }
    })
    for (const { drawing, role, chosen, ownFill } of colours) {
      const name = ownFill ? '--_koma-box-ink' : `--_koma-on-${role}`
      if (drawing.style.getPropertyValue(name) !== chosen) drawing.style.setProperty(name, chosen)
    }
  }
}

/** The role declarations that have no legible automatic foreground on this page (THM-027). */
export function roleContrastIn(page: HTMLElement) {
  const pageStyle = getComputedStyle(page)
  const read = paletteReader(page)
  const paper = read(pageStyle.backgroundColor, WHITE) ?? WHITE
  const body = read(pageStyle.color, paper)
  if (!body) return []
  const results: { element: HTMLElement; role: ColourRole; ratio: number }[] = []
  for (const element of page.querySelectorAll<HTMLElement>(ROLE_DRAWINGS)) {
    if (element.style.color || element.style.getPropertyValue('--_koma-box-own-fill')) continue
    const role = roleOn(element)
    if (explicitInk(element, page, role, getComputedStyle)) continue
    const fill = read(paintedRole(getComputedStyle(element), role), paper)
    if (!fill) continue
    const { ratio } = onRole(fill, body)
    if (ratio < 4.5) results.push({ element, role, ratio })
  }
  return results
}

/** Copy automatic inks from the measured HTML export to the corresponding standalone drawings. */
export function keepRoleColours(source: ParentNode, target: ParentNode) {
  const pages = source.querySelectorAll<HTMLElement>('.slide')
  for (const [index, page] of [...target.querySelectorAll<HTMLElement>('.slide')].entries()) {
    const paper = pages[index]?.style.getPropertyValue('--_koma-role-paper')
    if (paper) page.style.setProperty('--_koma-role-paper', paper)
  }
  const original = source.querySelectorAll<HTMLElement>(ROLE_DRAWINGS)
  for (const [index, drawing] of [...target.querySelectorAll<HTMLElement>(ROLE_DRAWINGS)].entries())
    for (const property of ['--_koma-on-primary', '--_koma-on-secondary', '--_koma-box-ink']) {
      const value = original[index]?.style.getPropertyValue(property)
      if (value) drawing.style.setProperty(property, value)
    }
}
