/**
 * A PowerPoint package's relationships between parts, and the placeholders of a slide as its
 * layout defines them (IO-013, IO-021): what each is for, and where it stands when the slide
 * leaves its position to the slide layout or the master, as most slides do. Slot inference reads
 * these; the elements are read as before.
 */
import type { ImportedPlaceholderRole } from '../ir'
import { ImportError } from '../ir'
import { attr, child, elements, is, type Namespace, path, type XmlElement } from '../xml'
import { type Parts, resolvePart } from './common'
import { A, compatible, type Relationships } from './pptx-text'

export const P: Namespace = [
  'http://schemas.openxmlformats.org/presentationml/2006/main',
  'http://purl.oclc.org/ooxml/presentationml/main',
]

const PACKAGE_RELS = 'http://schemas.openxmlformats.org/package/2006/relationships'

const folderOf = (part: string) => part.slice(0, part.lastIndexOf('/') + 1)
const relsOf = (part: string) =>
  `${folderOf(part)}_rels/${part.slice(part.lastIndexOf('/') + 1)}.rels`

/** The relationships of a part (`''` for the package's own), their targets resolved. */
export async function relationships(parts: Parts, part: string): Promise<Relationships> {
  const found = new Map<string, { target: string; type: string; external: boolean }>()
  const root = await parts.xml(relsOf(part))
  for (const rel of elements(root, PACKAGE_RELS, 'Relationship')) {
    const id = attr(rel, 'Id')
    const target = attr(rel, 'Target')
    if (!id || target === undefined) continue
    const external = attr(rel, 'TargetMode') === 'External'
    const resolved = external ? target : resolvePart(folderOf(part), target)
    if (resolved !== undefined)
      found.set(id, { target: resolved, type: attr(rel, 'Type') ?? '', external })
  }
  return found
}

/** The first part inside the package that a relationship of the type suffix points to. */
export const ofType = (rels: Relationships, suffix: string) =>
  [...rels.values()].find((rel) => !rel.external && rel.type.endsWith(`/${suffix}`))?.target

/** A slide placeholder's `p:ph`: its type (`obj` when left out) and index. */
export interface PlaceholderKey {
  readonly type: string
  readonly idx: string | undefined
}

export const placeholderKey = (ph: XmlElement): PlaceholderKey => ({
  type: attr(ph, 'type') ?? 'obj',
  idx: attr(ph, 'idx'),
})

/** What a placeholder type is for; a table, chart or media placeholder holds body content. */
export function roleOf(type: string): ImportedPlaceholderRole {
  if (type === 'title' || type === 'ctrTitle') return 'title'
  if (type === 'subTitle') return 'subtitle'
  if (type === 'pic') return 'picture'
  return 'body'
}

interface Defined {
  readonly key: PlaceholderKey
  readonly xfrm: XmlElement | undefined
}

function defined(root: XmlElement | undefined): Defined[] {
  const found: Defined[] = []
  const walk = (tree: XmlElement | undefined) => {
    for (const node of compatible(elements(tree))) {
      if (is(node, P, 'grpSp')) walk(node)
      const ph = path(node, P, 'nvSpPr', 'nvPr', 'ph') ?? path(node, P, 'nvPicPr', 'nvPr', 'ph')
      if (ph)
        found.push({ key: placeholderKey(ph), xfrm: child(child(node, P, 'spPr'), A, 'xfrm') })
    }
  }
  walk(path(root, P, 'cSld', 'spTree'))
  return found
}

// What the master's placeholder of each kind is: a master has one title and one body.
function masterType(type: string): string {
  if (type === 'title' || type === 'ctrTitle') return 'title'
  return type === 'subTitle' ? 'body' : type
}
const sameKind = (a: string, b: string) =>
  a === b || (roleOf(a) === 'title' && roleOf(b) === 'title')

/**
 * Where a placeholder stands when the slide does not say: the layout's placeholder with the same
 * index, else of the same type, else the master's of its kind. Undefined when none places it.
 */
function inheritedPlacement(
  layout: XmlElement | undefined,
  master: XmlElement | undefined,
): (key: PlaceholderKey) => XmlElement | undefined {
  const fromLayout = defined(layout)
  const fromMaster = defined(master)
  return ({ type, idx }) => {
    const byIndex = idx === undefined ? undefined : fromLayout.find((d) => d.key.idx === idx)
    const byType = fromLayout.find((d) => sameKind(d.key.type, type))
    const inMaster = fromMaster.find((d) => masterType(d.key.type) === masterType(type))
    return (byIndex ?? byType)?.xfrm ?? inMaster?.xfrm
  }
}

type Placement = (key: PlaceholderKey) => XmlElement | undefined

/**
 * A slide's layout kind (`title`, `twoObj`, `secHead`), as the file names it, and where its
 * layout and master place its placeholders. Read leniently: a damaged layout or master only
 * loses what it would have told; an unsafe part still refuses the file (IO-015).
 */
export async function slideLayout(
  parts: Parts,
  rels: Relationships,
): Promise<{ readonly kind?: string; readonly inherited: Placement }> {
  try {
    const part = ofType(rels, 'slideLayout')
    if (!part) return { inherited: () => undefined }
    const masterPart = ofType(await relationships(parts, part), 'slideMaster')
    const layout = await parts.xml(part)
    const master = masterPart ? await parts.xml(masterPart) : undefined
    const kind = attr(layout, 'type')
    return { ...(kind && { kind }), inherited: inheritedPlacement(layout, master) }
  } catch (error) {
    if (error instanceof ImportError && error.reason === 'unsafe-archive') throw error
    return { inherited: () => undefined }
  }
}
