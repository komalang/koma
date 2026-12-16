import type { Finding, FindingCode, FindingHint } from '../lang/core'

/**
 * Findings shown in the source with what happens and how to fix it, on hover (LANG-018).
 * Each names its words in the interface's language (I18N).
 */
const TITLES = {
  'flow-over-slots': 'flowOverFramesTitle',
  'unknown-tag': 'unknownTagTitle',
  'unsupported-rotation': 'rotationUnsupported',
  'missing-colon': 'missingColonTitle',
  'joined-tag': 'joinedTagTitle',
  'misplaced-settings': 'misplacedSettingsTitle',
  'dashes-not-rule': 'dashesNotRuleTitle',
  'presentation-attribute': 'lookAttributeTitle',
  'line-no-height': 'lineNoHeightTitle',
  'invalid-unquoted-scalar': 'invalidUnquotedScalarTitle',
  'part-selector-unmatched': 'partSelectorUnmatchedTitle',
  'legacy-page-grid': 'legacyPageGridTitle',
  'image-body': 'imageBodyTitle',
  'figure-child-unsupported': 'figureChildUnsupportedTitle',
  'figure-caption-split': 'figureCaptionSplitTitle',
  'figure-attribute-ignored': 'figureAttributeIgnoredTitle',
  'radius-on-ellipse': 'radiusOnEllipseTitle',
  'shape-border-radius': 'shapeBorderRadiusTitle',
  'unknown-target': 'unknownTargetTitle',
  'line-end-overridden': 'lineEndOverriddenTitle',
  'line-points-overridden': 'linePointsOverriddenTitle',
  'line-label-content': 'lineLabelContentTitle',
  'label-at-unused': 'labelAtUnusedTitle',
  'tab-indent': 'tabIndentTitle',
  'root-outside-math': 'rootOutsideMathTitle',
  'unclosed-settings': 'unclosedSettingsTitle',
  'bare-word': 'bareWordTitle',
  'unknown-attribute': 'unknownAttributeTitle',
  'group-attribute': 'groupAttributeTitle',
  'empty-group': 'emptyGroupTitle',
  'unsupported-declaration': 'unsupportedDeclarationTitle',
  'misplaced-scoped-block': 'scopedBlockReservedTitle',
  'css-file-unavailable': 'cssFileUnavailableTitle',
  'citation-unsupported': 'citationUnsupportedTitle',
  'empty-span': 'emptySpanTitle',
  'deep-heading': 'deepHeadingTitle',
  'step-css-motion-not-exported': 'stepCssMotionNotExportedTitle',
  'step-effect-unused': 'stepEffectUnusedTitle',
  'role-contrast': 'roleContrastTitle',
  'unknown-class': 'unknownClassTitle',
  'empty-definition': 'emptyDefinitionTitle',
  'theme-slot-no-geometry': 'themeSlotUnplacedTitle',
  'theme-slot-duplicate': 'themeSlotDuplicateTitle',
  'theme-layouts-unused': 'themeLayoutsUnusedTitle',
  'type-not-set': 'typeNotSetTitle',
  'type-unused-feature': 'typeUnusedFeatureTitle',
  'complex-title-content': 'complexTitleContentTitle',
  'delimiter-text-reserved': 'delimiterTextReservedTitle',
  'unknown-note-attribute': 'unknownNoteAttributeTitle',
  'unknown-memo-attribute': 'unknownMemoAttributeTitle',
  'notes-time': 'notesTimeTitle',
  'duplicate-id': 'duplicateIdTitle',
  'name-without-colon': 'unknownNameTextTitle',
  'unclosed-element': 'unclosedBoxTitle',
  'stray-close-line': 'strayCloseLineTitle',
  'unclosed-fence': 'unclosedFenceTitle',
  'duplicate-attribute': 'duplicateAttributeTitle',
  'missing-unit': 'missingUnitTitle',
  'bad-unit': 'badUnitTitle',
  'zero-size': 'zeroSizeTitle',
  'bad-weight': 'badWeightTitle',
  'split-unresolved': 'splitUnresolvedTitle',
  'bad-value': 'badValueTitle',
  'text-marker': 'textMarkerTitle',
  'duplicate-footnote': 'duplicateFootnoteTitle',
  'unclosed-notes': 'unclosedNotesTitle',
  'unclosed-memo': 'unclosedMemoTitle',
  // Found while drawing for a still output; there is no source run to underline.
  'animation-static': 'animationStaticTitle',
  'font-unavailable': 'fontUnavailableTitle',
  'csv-uneven': 'csvUnevenTitle',
  'chart-not-number': 'chartNotNumberTitle',
  'chart-data-conflict': 'chartDataConflictTitle',
  'chart-no-data': 'chartNoDataTitle',
  // The tree's shape is checked after reading; a source file never produces these.
  'root-not-container': 'treeShapeTitle',
  'not-a-page': 'treeShapeTitle',
  'unknown-head': 'treeShapeTitle',
  'misplaced-child': 'treeShapeTitle',
  'mixed-free-box': 'treeShapeTitle',
} as const satisfies Partial<Record<FindingCode, string>>

export const FINDING_TITLES: Partial<Record<FindingCode, TitleKey>> = TITLES

const ELEMENT_FIRST = new Set(['figure', 'image', 'table', 'line', 'curve'])

/** A curve's formula that cannot be used, as its finding's detail says it (LANG-031). */
const FORMULA = /^curve f: (?:unknown name (\S+)|.+)$/

/**
 * The words a finding is said in: its code's, or, for a curve's formula, the formula's own,
 * naming the name it does not know (LANG-031), or, for a split caption begun on the figure's
 * opening line, which has no fix, where to move it by hand (LANG-034).
 */
export function findingTitle(finding: Finding): TitleKey | undefined {
  if (finding.code === 'step-effect-unused' && finding.detail === 'shared-step')
    return 'stepEffectSharedTitle'
  if (finding.code === 'figure-caption-split' && finding.detail === 'opening-line')
    return 'figureCaptionSplitOpeningLineTitle'
  const formula = finding.code === 'bad-value' ? FORMULA.exec(finding.detail ?? '') : null
  if (formula) return formula[1] ? 'badFormulaNameTitle' : 'badFormulaTitle'
  return FINDING_TITLES[finding.code]
}

/**
 * Findings without a range that are underlined on the whole of their line, from its first
 * written character, so the source pane can say them.
 */
export const UNDERLINED_BY_LINE: ReadonlySet<FindingCode> = new Set([
  'duplicate-id',
  'name-without-colon',
  'unclosed-element',
  'stray-close-line',
  'unclosed-fence',
  'duplicate-attribute',
  'missing-unit',
  'bad-unit',
  'zero-size',
  'bad-weight',
  'split-unresolved',
  'bad-value',
  'text-marker',
  'duplicate-footnote',
  'unclosed-notes',
  'unclosed-memo',
])

/**
 * The name a finding's words say inside the sentence, read from its detail: the attribute a value
 * is wrong for (`r`, `style: …`, `figure src`), or the footnote's label.
 */
export function findingValues(finding: Finding): Record<string, string> | undefined {
  const detail = finding.detail?.trim()
  if (!detail) return undefined
  if (finding.code === 'duplicate-footnote') return { label: detail }
  if (finding.code === 'notes-time') return { time: detail }
  if (
    finding.code === 'group-attribute' ||
    finding.code === 'presentation-attribute' ||
    finding.code === 'invalid-unquoted-scalar' ||
    finding.code === 'figure-child-unsupported' ||
    finding.code === 'figure-attribute-ignored' ||
    finding.code === 'unknown-attribute'
  )
    return { name: detail }
  if (finding.code === 'bad-value') {
    const formula = FORMULA.exec(detail)
    if (formula) return formula[1] ? { identifier: formula[1] } : undefined
    // `figure src`, `table src` and `line arrow` name the element first, then the attribute.
    const [first = detail, second] = detail.split(/[\s:]+/)
    return { name: ELEMENT_FIRST.has(first) && second ? second : first }
  }
  return undefined
}

/** The words for each hint said with a finding (LANG-003, LANG-020, I18N). */
const HINTS = {
  'deck-settings': 'hintDeckSettings',
  'quote-colon': 'hintQuoteColon',
  'page-break': 'hintPageBreak',
} as const satisfies Record<FindingHint, string>

export const FINDING_HINTS: Record<FindingHint, HintKey> = HINTS

/** The words a finding's title is said in. */
export type TitleKey =
  | (typeof TITLES)[keyof typeof TITLES]
  | 'stepEffectSharedTitle'
  | 'figureCaptionSplitOpeningLineTitle'
  | 'badFormulaNameTitle'
  | 'badFormulaTitle'

/** The words a finding's hint is said in. */
export type HintKey = (typeof HINTS)[keyof typeof HINTS]
