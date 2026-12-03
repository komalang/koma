/** Checked theme slot frames by layout name, in percentages of page width and height. */
export type CustomKomaLayouts = Readonly<
  Record<string, Readonly<Record<string, readonly [number, number, number, number]>>>
>
