import { readDeckCss } from '../../core/lang/css/deck-css'
import {
  assertPackageCssFonts,
  UNVERIFIED_PACKAGE_FONT,
} from '../../core/model/resources/package-fonts'
import type { DocumentByteFile } from './document-files'

/** Inspect the actual immutable files going into a new package, including retained snapshots. */
export function assertKomaDocFonts(files: readonly DocumentByteFile[]): void {
  for (const file of files) {
    if (/\.(woff2?|ttf|otf|eot|pf[ab])$/i.test(file.path)) throw Error(UNVERIFIED_PACKAGE_FONT)
    if (/\.css$/i.test(file.path))
      assertPackageCssFonts(new TextDecoder('utf-8', { fatal: true }).decode(file.bytes))
    else if (/\.koma$/i.test(file.path)) {
      const source = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(file.bytes)
      for (const piece of readDeckCss(source).pieces)
        if (piece.kind === 'inline') assertPackageCssFonts(piece.css)
    }
  }
}
