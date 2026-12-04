export interface DocumentSettings {
  title?: string
  theme?: string
  aspect?: string
  /** The page size, such as `16:9` or `A4 landscape` (PAGE-001). */
  size?: string
  /** Every key as written, known or not (FMT-002). */
  data: Record<string, unknown>
  problems: string[]
}
