/** `koma new` (CLI-002): a new deck of its kind, never over a file that is there. */
import { pageSource } from '../../core/lang/semantics/pages/new-page'
import {
  KIND_SIZES,
  readDocumentType,
  readPageSize,
} from '../../core/lang/semantics/pages/page-size'
import { DEFAULT_THEME } from '../../core/model/themes/theme'
import { type Env, encoder, Failure, save, standardForm, versionOf } from './common'

/**
 * CLI-002: a new deck, never over a file that is there. Slides start with a cover and a content
 * page; a document with a cover and a page that flows from the top; a poster with one page that
 * flows from the top (PAGE-003, PAGE-004). The size is the kind's first unless one is given.
 */
export function create(
  env: Env,
  file: string,
  name = 'Untitled',
  givenSize: string | undefined,
  json: boolean,
  givenKind = 'slide',
) {
  const kind = readDocumentType(givenKind)
  if (!kind)
    throw new Failure(
      'usage',
      `koma new: no kind named ${givenKind}; write slide, article or poster`,
    )
  const size = givenSize ?? (KIND_SIZES[kind][0] as string)
  if (!readPageSize(size)) throw new Failure('usage', `koma new: no page size named ${size}`)
  if (env.exists(file)) throw new Failure('exists', `koma new: ${file} is there already`)
  const pages =
    kind === 'slide'
      ? `${pageSource('cover')}\n${pageSource('content')}`
      : kind === 'article'
        ? `${pageSource('cover', 'blank')}\n${pageSource('blank', 'blank')}`
        : pageSource('blank', 'blank')
  // Slides on paper say so, as `koma check` would otherwise ask which kind is meant (PAGE-003).
  const paper = readPageSize(size)?.print !== undefined
  const kindLine = kind === 'slide' && !paper ? '' : `type: ${kind}\n`
  // Written in the standard form, so `koma check` has nothing to say about a new deck.
  const text = standardForm(
    `===\ntitle: ${name}\n${kindLine}size: ${size}\ntheme: ${DEFAULT_THEME}\n===\n${pages}`,
  ).out
  save(env, file, text, true)
  if (json)
    env.stdout(
      `${JSON.stringify({ file, digest: versionOf(encoder.encode(text)), findings: [] })}\n`,
    )
  return 0
}
