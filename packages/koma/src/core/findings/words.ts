import type { HintKey, TitleKey } from './finding-titles'
import type { LayoutKey } from './layout-notice'

/**
 * The words a finding is said in (LANG-018, EMB-001): its title, its hints, a layout notice and
 * where it is. KomaDocs says them from its interface's messages; the try-it embeds carry their
 * own (packages/koma/src/embed/finding-words.ts), and a test keeps the two the same.
 */
export type FindingWordKey =
  | TitleKey
  | HintKey
  | LayoutKey
  | 'placeDeckSettings'
  | 'placePageSettings'
  | 'placePage'
  | 'placeLine'
  | 'noticeDetails'
  | 'noticeAt'
  | 'settingsProblemLine'

/** Says one finding word with its values, in some language. */
export type SayFinding = (
  key: FindingWordKey,
  values?: Readonly<Record<string, string | number>>,
) => string
