/**
 * A table's styles (TBL-008): classes on a `[table]` that the theme draws, any of them together.
 * `grid` rules every column and row, `striped` grounds every other body row, `accent` draws a
 * thick accent line over the table and sets its header row on a faint accent ground, and
 * `row-heads` makes the first column the rows' headers.
 */
export const TABLE_STYLES = ['grid', 'striped', 'accent', 'row-heads'] as const

export type TableStyle = (typeof TABLE_STYLES)[number]

/** Whether `name` is one of the table styles. */
export const isTableStyle = (name: string): name is TableStyle =>
  (TABLE_STYLES as readonly string[]).includes(name)
