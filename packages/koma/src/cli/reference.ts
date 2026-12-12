/**
 * The Koma writing reference served to AI agents over MCP (MCP-001, MCP-004, MCP-011, AGT-001):
 * the package's own `llms.txt` and `llms-full.txt`, built into the CLI so `koma mcp` and
 * `komadocs mcp` read them without the repository, the network, the app or a shared document.
 * They hold no document content, so they are always available.
 */

import quick from '../../llms.txt?raw'
import full from '../../llms-full.txt?raw'

export const QUICK_REFERENCE_URI = 'koma://reference/quick'
export const FULL_REFERENCE_URI = 'koma://reference/full'

/** The two references as MCP resources (`resources/list`). */
const REFERENCE_RESOURCES = [
  {
    uri: QUICK_REFERENCE_URI,
    name: 'Koma Quick Reference',
    description: 'The essentials of Koma markup in one page. Read before writing Koma.',
    mimeType: 'text/markdown',
  },
  {
    uri: FULL_REFERENCE_URI,
    name: 'Koma Writing Reference',
    description: 'The whole writing reference: settings, elements, layouts, math, themes, notes.',
    mimeType: 'text/markdown',
  },
] as const

const TEXTS: Record<string, string> = {
  [QUICK_REFERENCE_URI]: quick,
  [FULL_REFERENCE_URI]: full,
}

/** How a server tells its client what it may do with documents. */
export type ReferenceMode = 'app' | 'file'

/**
 * The `initialize` result's `instructions`: what Koma is, its few essentials, where the rest is,
 * and how to check an edit. The file server only reads, so it never proposes.
 */
export function mcpInstructions(mode: ReferenceMode): string {
  const editing =
    mode === 'app'
      ? [
          'To change a document: read it with koma_get_pages or koma_get_selection, send',
          'koma_propose_edit with the digest you read, then check the result with koma_lint and',
          'koma_render_pages. The author reviews every proposal; the source changes only when they',
          'accept it. Documents are readable only while the author shares them in KomaDocs.',
        ]
      : [
          'This server only reads the files it was started with: koma_list_documents,',
          'koma_get_document and koma_get_pages. It never changes them; write with your own tools',
          'and check every file with `koma check <file>`.',
        ]
  return [
    'Koma is a plain-text language for slides, articles and posters. It is new and probably not',
    'in your training data. It is not Markdown slides, Marp or reveal.js: do not guess its syntax.',
    '',
    'Essentials:',
    '- Document settings are YAML between two `===` lines at the top of the file.',
    '- `+++` alone on a line, with a blank line before and after, starts the next page.',
    '- A page’s own settings are YAML between two `---` lines before its content. `---` is never',
    '  a rule or a page break; a horizontal rule is `***`.',
    '- An element is a tag and its content in brackets, as `[title: Night crossings]`. The tag',
    '  always ends with `:`. Content over several lines is indented two spaces; `]` alone closes it.',
    '- Slots put content in the layout: `[label: …]`, `[title: …]`, `[subtitle: …]`, `[main: …]`.',
    '- Text inside is Markdown; math is LaTeX between `$` signs or `$$` lines.',
    '- Speaker notes sit between two `"""` lines after the page’s content.',
    '',
    'Before writing more than a few lines, and for layouts, [shape], [line], [group step=…],',
    'math, themes or diagnostic codes, read the full reference: call koma_get_reference',
    `(scope "full", or a topic such as "math" or "speaker notes") or read the resource ${FULL_REFERENCE_URI}.`,
    `${QUICK_REFERENCE_URI} holds the essentials. Both are offline and hold no document content.`,
    '',
    ...editing,
  ].join('\n')
}

/** The read-only tool for clients that do not look at resources (MCP-004, MCP-011). */
export const REFERENCE_TOOL = {
  name: 'koma_get_reference',
  description:
    'Read the Koma writing reference. Koma is not Markdown, Marp or reveal.js: call this before writing or editing Koma. scope "quick" (default) gives the essentials, "full" the whole reference; topic returns the matching sections. Offline; holds no document content.',
  inputSchema: {
    type: 'object',
    properties: {
      scope: { type: 'string', enum: ['quick', 'full'], description: 'Default quick.' },
      topic: {
        type: 'string',
        description: 'A heading or word to look up in the full reference, such as "math".',
      },
    },
    additionalProperties: false,
  },
  annotations: {
    readOnlyHint: true,
    destructiveHint: false,
    idempotentHint: true,
    openWorldHint: false,
  },
} as const

/** One line pointing a document tool's reader at the reference. */
export const REFERENCE_HINT = 'For Koma syntax, call koma_get_reference first.'

interface Section {
  readonly heading: string
  readonly text: string
}

/** The full reference's `##` and `###` sections, each up to the next heading of its level or above. */
function sectionsOf(text: string): Section[] {
  const lines = text.split('\n')
  const sections: Section[] = []
  let fence = false
  const headings: { at: number; level: number; heading: string }[] = []
  lines.forEach((line, at) => {
    if (/^\s*(```|~~~)/.test(line)) fence = !fence
    const match = fence ? null : /^(#{2,3}) (.+)$/.exec(line)
    if (match?.[1] && match[2]) headings.push({ at, level: match[1].length, heading: match[2] })
  })
  headings.forEach((heading, index) => {
    const next = headings.slice(index + 1).find((later) => later.level <= heading.level)
    sections.push({
      heading: heading.heading,
      text: lines
        .slice(heading.at, next?.at ?? lines.length)
        .join('\n')
        .trimEnd(),
    })
  })
  return sections
}

/**
 * The reference text for `koma_get_reference`: the quick or full reference, or with a topic the
 * full reference's sections whose heading names it, else those whose text mentions it, else the
 * headings to choose from.
 */
export function referenceText(args: { scope?: unknown; topic?: unknown }): {
  text: string
  matched?: boolean
} {
  const topic = typeof args.topic === 'string' ? args.topic.trim().toLowerCase() : ''
  if (!topic) return { text: args.scope === 'full' ? full : quick }
  const sections = sectionsOf(full)
  const byHeading = sections.filter((section) => section.heading.toLowerCase().includes(topic))
  const found = byHeading.length
    ? byHeading
    : sections.filter((section) => section.text.toLowerCase().includes(topic)).slice(0, 3)
  if (found.length)
    return { text: found.map((section) => section.text).join('\n\n'), matched: true }
  return {
    text: `No section mentions "${args.topic}". Sections:\n${sections.map((section) => `- ${section.heading}`).join('\n')}`,
    matched: false,
  }
}

/** The result of a `koma_get_reference` call, in the shape of an MCP tool result. */
export function referenceToolResult(args: unknown) {
  const params = typeof args === 'object' && args !== null ? (args as Record<string, unknown>) : {}
  const { text } = referenceText(params)
  return { content: [{ type: 'text', text }] }
}

/**
 * Answers `resources/list` and `resources/read`, or returns undefined for another method.
 * An unknown URI is invalid params (-32602).
 */
export function referenceResourceReply(
  method: string,
  params: unknown,
): { result: Record<string, unknown> } | { error: { code: number; message: string } } | undefined {
  if (method === 'resources/list') return { result: { resources: REFERENCE_RESOURCES } }
  if (method === 'resources/templates/list') return { result: { resourceTemplates: [] } }
  if (method !== 'resources/read') return undefined
  const uri =
    typeof params === 'object' && params !== null ? (params as { uri?: unknown }).uri : undefined
  const text = typeof uri === 'string' ? TEXTS[uri] : undefined
  if (typeof uri !== 'string' || text === undefined)
    return { error: { code: -32602, message: `Unknown resource: ${String(uri)}` } }
  return { result: { contents: [{ uri, mimeType: 'text/markdown', text }] } }
}
