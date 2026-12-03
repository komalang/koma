/**
 * A shared package's source without the setting that names its frozen theme (KDOC-011), for
 * tests that compare the rest of the source with what was written: the whole settings block
 * when the theme was all it held, else the one `theme:` line. Fails when there is none.
 */
export function withoutFrozenTheme(source: string): string {
  const block =
    /^(﻿?)===(\r?\n)theme: assets\/themes\/koma-snapshot-[0-9a-f]{64}\/theme\.koma\2===\2\2/.exec(
      source,
    )
  if (block) return (block[1] ?? '') + source.slice(block[0].length)
  const line = /theme: assets\/themes\/koma-snapshot-[0-9a-f]{64}\/theme\.koma\r?\n/
  if (!line.test(source)) throw Error(`No frozen theme in: ${source.slice(0, 120)}`)
  return source.replace(line, '')
}

/**
 * A package that names a built-in theme instead of carrying it, as one written before KDOC-011
 * or by another tool may: the source as given and its info, nothing else. Koma never writes one.
 */
export async function namedThemeKomaDoc(
  source: string,
  info: Readonly<Record<string, unknown>>,
): Promise<Uint8Array> {
  const { default: JSZip } = await import('jszip')
  const zip = new JSZip()
  zip.file('Content.textbundle/info.json', JSON.stringify(info, null, 2))
  zip.file('Content.textbundle/text.koma', source)
  return zip.generateAsync({ type: 'uint8array' })
}

/** The source with its frozen theme named as the built-in one it was frozen from. */
export function withFrozenThemeNamed(source: string, name: string): string {
  const pattern = /theme: assets\/themes\/koma-snapshot-[0-9a-f]{64}\/theme\.koma/g
  const found = source.match(pattern) ?? []
  if (found.length !== 1) throw Error(`Expected one frozen theme in: ${source.slice(0, 120)}`)
  return source.replace(pattern, `theme: ${name}`)
}

/** Whether a source starts with the settings block that names its frozen theme. */
export const startsWithFrozenTheme = (source: string) =>
  /^﻿?===\r?\ntheme: assets\/themes\/koma-snapshot-[0-9a-f]{64}\/theme\.koma\r?\n===/.test(source)

/** The source without its frozen theme setting when it has one; otherwise as it is. */
export const stripFrozenTheme = (source: string) =>
  /theme: assets\/themes\/koma-snapshot-[0-9a-f]{64}\/theme\.koma\r?\n/.test(source)
    ? withoutFrozenTheme(source)
    : source

/** Whether a package path is inside a frozen theme copy (KDOC-011). */
export const isFrozenThemePath = (path: string) =>
  /^assets\/themes\/koma-snapshot-[0-9a-f]{64}\//.test(path)

/** A package's files without its frozen theme copy, for tests that list the deck's own files. */
export const withoutFrozenThemeFiles = <T extends { path: string }>(files: readonly T[]): T[] =>
  files.filter((file) => !isFrozenThemePath(file.path))

/**
 * What a package must carry for a deck on a built-in theme (KDOC-011): its source with `theme:`
 * pointing at the frozen copy, and that copy's files, made as the product makes them.
 */
export async function expectedFrozenBuiltIn(text: string): Promise<{
  text: string
  files: readonly { path: string; bytes: Uint8Array }[]
}> {
  const { withBuiltInThemeFrozen } = await import('./komadoc-builtin-theme')
  const { snapshot, frozen } = await withBuiltInThemeFrozen({ text, syntax: 'koma' })
  if (!frozen) throw Error('Not a deck on a built-in theme')
  return { text: snapshot.text, files: snapshot.themeFiles ?? [] }
}
