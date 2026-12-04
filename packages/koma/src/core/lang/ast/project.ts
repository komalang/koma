import { lineFeeds } from '../format/line-feeds'
import { projectWritten, type Read } from '../text'
import { astProjectScan } from './scan'
import type { AstDocument } from './tree'

/** What is written, read from the concrete syntax tree alone (LANG-013, ADR-0020). */
export function projectAst(written: string, tree: AstDocument): Read {
  const source = lineFeeds(written)
  return projectWritten(source, astProjectScan(source, tree))
}
