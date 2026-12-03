/** A tag describes a Koma element's content and default meaning; placement is separate. */
export type KomaSemantic =
  | 'title'
  | 'label'
  | 'footer'
  | 'subtitle'
  | 'authors'
  | 'affiliations'
  | 'date'

export interface KomaTagDefinition {
  /**
   * Content behavior, not the rendered outline or the element's placement rectangle. A `group`
   * holds elements without being one: what it holds is read as if it were not there (LANG-027).
   */
  content: 'flow' | 'column' | 'row' | 'group'
  semantic?: KomaSemantic
  defaultSlot?: string
}

/** Built-ins use the same definition shape as validated custom tags. */
export const BUILTIN_KOMA_TAGS: Readonly<Record<string, KomaTagDefinition>> = {
  box: { content: 'flow' },
  callout: { content: 'flow' },
  shape: { content: 'flow' },
  line: { content: 'flow' },
  curve: { content: 'flow' },
  col: { content: 'column' },
  row: { content: 'row' },
  group: { content: 'group' },
  label: { content: 'flow', semantic: 'label', defaultSlot: 'label' },
  title: { content: 'flow', semantic: 'title', defaultSlot: 'title' },
  subtitle: { content: 'flow', semantic: 'subtitle', defaultSlot: 'subtitle' },
  main: { content: 'flow', defaultSlot: 'main' },
  footer: { content: 'flow', semantic: 'footer', defaultSlot: 'footer' },
  authors: { content: 'flow', semantic: 'authors', defaultSlot: 'authors' },
  affiliations: { content: 'flow', semantic: 'affiliations', defaultSlot: 'affiliations' },
  date: { content: 'flow', semantic: 'date', defaultSlot: 'date' },
  figure: { content: 'flow' },
  image: { content: 'flow' },
  table: { content: 'flow' },
  math: { content: 'flow' },
  code: { content: 'flow' },
  diagram: { content: 'flow' },
  chart: { content: 'flow' },
}

/** Built-in elements whose body is language text, not Markdown or nested Koma. */
export const rawKomaTag = (name: string | null | undefined): boolean =>
  name === 'math' || name === 'code' || name === 'diagram' || name === 'chart'

/** Own names only: prototype properties are not tag declarations. */
export function builtinKomaTag(name: string): KomaTagDefinition | undefined {
  return Object.hasOwn(BUILTIN_KOMA_TAGS, name) ? BUILTIN_KOMA_TAGS[name] : undefined
}

export type KomaTagDeclarations = Readonly<Record<string, { readonly extends: string }>>
export interface ResolvedKomaTags {
  tags: Readonly<Record<string, KomaTagDefinition>>
  problems: string[]
}

/** HTML's valid custom element names; Koma reserves this namespace for theme tags. */
const HTML_RESERVED = new Set([
  'annotation-xml',
  'color-profile',
  'font-face',
  'font-face-src',
  'font-face-uri',
  'font-face-format',
  'font-face-name',
  'missing-glyph',
])

/**
 * Names Koma CSS gives to what Koma draws on a page or inside an element, never a tag (LANG-020,
 * LANG-038): the page number, the page's bands (THM-023) and Markdown parts.
 */
const KOMA_RESERVED = new Set([
  'page-number',
  'page-header',
  'page-body',
  'page-footer',
  'p',
  'li',
  'h3',
  'img',
  'th',
  'td',
])

export function isCustomKomaTagName(name: string): boolean {
  return (
    /^[a-z]/.test(name) &&
    name.includes('-') &&
    !/[A-Z\0\t\n\f\r />]/.test(name) &&
    !HTML_RESERVED.has(name) &&
    !KOMA_RESERVED.has(name)
  )
}

/** Resolve a single supported built-in base; a slot does not declare a tag. */
export function resolveKomaTags(declarations: KomaTagDeclarations): ResolvedKomaTags {
  const tags: Record<string, KomaTagDefinition> = Object.assign(
    Object.create(null),
    BUILTIN_KOMA_TAGS,
  )
  const problems: string[] = []
  for (const name of Object.keys(declarations)) {
    if (!isCustomKomaTagName(name) && !Object.hasOwn(BUILTIN_KOMA_TAGS, name)) {
      problems.push(`invalid tag name "${name}"`)
      continue
    }
    if (Object.hasOwn(BUILTIN_KOMA_TAGS, name)) {
      problems.push(`tag "${name}": built-in definitions cannot be replaced`)
      continue
    }
    const declaration = declarations[name]
    const base =
      declaration && typeof declaration.extends === 'string'
        ? builtinKomaTag(declaration.extends)
        : undefined
    if (base?.content !== 'flow' || rawKomaTag(declaration?.extends)) {
      problems.push(`tag "${name}": unsupported base "${declaration?.extends ?? ''}"`)
      continue
    }
    tags[name] = {
      content: base.content,
      defaultSlot: name,
      ...(base.semantic === undefined ? {} : { semantic: base.semantic }),
    }
  }
  return { tags, problems }
}
