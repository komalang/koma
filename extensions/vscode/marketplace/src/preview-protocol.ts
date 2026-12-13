/** Messages between the preview host and its Webview, checked on arrival on both sides. */

export const EXPORT_FORMATS = ['pdf', 'html', 'pptx'] as const
export type ExportFormat = (typeof EXPORT_FORMATS)[number]

/** What the Webview draws for an export: PDF is printed by a local browser from print HTML. */
export type ExportDrawing = 'print-html' | 'html' | 'pptx'

export const drawingFor = (format: ExportFormat): ExportDrawing =>
  format === 'pdf' ? 'print-html' : format

export interface Snapshot {
  kind: 'snapshot'
  revision: number
  text: string
  /** The deck file's name, which titles exports. */
  name: string
  images: [string, string][]
  cssFiles?: [string, string][] | undefined
  theme?: { text: [string, string][]; assets: [string, string][] } | undefined
  problem?: string | undefined
}

export type HostMessage =
  | Snapshot
  | { kind: 'reveal'; page: number }
  | { kind: 'draw-export'; id: number; drawing: ExportDrawing }

export type WebviewMessage =
  | { kind: 'ready' }
  | { kind: 'export'; format: ExportFormat }
  | { kind: 'exported'; id: number; data: string; encoding: 'utf8' | 'base64' }
  | { kind: 'export-failed'; id: number; message: string }

const record = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null

const exportFormat = (value: unknown): value is ExportFormat =>
  typeof value === 'string' && (EXPORT_FORMATS as readonly string[]).includes(value)

const id = (value: unknown): value is number => Number.isSafeInteger(value) && Number(value) > 0

/** A message the Webview sent, or nothing when it is not one the host understands. */
export function webviewMessage(value: unknown): WebviewMessage | undefined {
  if (!record(value)) return undefined
  switch (value.kind) {
    case 'ready':
      return { kind: 'ready' }
    case 'export':
      return exportFormat(value.format) ? { kind: 'export', format: value.format } : undefined
    case 'exported':
      return id(value.id) &&
        typeof value.data === 'string' &&
        (value.encoding === 'utf8' || value.encoding === 'base64')
        ? { kind: 'exported', id: value.id, data: value.data, encoding: value.encoding }
        : undefined
    case 'export-failed':
      return id(value.id)
        ? {
            kind: 'export-failed',
            id: value.id,
            message: typeof value.message === 'string' ? value.message : 'Export failed.',
          }
        : undefined
    default:
      return undefined
  }
}

/** A message the host sent, or nothing when it is not one the Webview understands. */
export function hostMessage(value: unknown): HostMessage | undefined {
  if (!record(value)) return undefined
  if (value.kind === 'snapshot')
    return Number.isSafeInteger(value.revision) &&
      typeof value.text === 'string' &&
      Array.isArray(value.images)
      ? (value as unknown as Snapshot)
      : undefined
  if (value.kind === 'reveal')
    return Number.isSafeInteger(value.page) && Number(value.page) >= 0
      ? { kind: 'reveal', page: Number(value.page) }
      : undefined
  if (value.kind === 'draw-export')
    return id(value.id) &&
      (value.drawing === 'print-html' || value.drawing === 'html' || value.drawing === 'pptx')
      ? { kind: 'draw-export', id: value.id, drawing: value.drawing }
      : undefined
  return undefined
}
