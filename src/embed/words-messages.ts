/** Messages for the try-it embeds on komalang.org (EMB-001), kept out of the app's first route. */
export const embedEn = {
  embedSource: 'Source',
  embedOutput: 'Output of koma export',
  embedEditorLabel: 'Koma source, editable',
  embedReset: 'Undo Changes',
  embedResetHint: 'Bring back the sample as it was',
  embedEditHint: 'Edit the text — the slide redraws as you type.',
  embedPrevious: 'Previous Page',
  embedNext: 'Next Page',
  embedPageOf: '{page} / {pages}',
  embedPreviewLabel: 'Pages drawn from the source',
  embedDrawing: 'Drawing…',
  embedMoreProblems: 'and {count} more',
  embedDrawFailed: 'This text could not be drawn: {detail}',
} as const

export type EmbedMessageKey = keyof typeof embedEn

export const embedJa: { readonly [Key in EmbedMessageKey]: string } = {
  embedSource: 'ソース',
  embedOutput: 'koma export の出力',
  embedEditorLabel: 'Koma のソース（編集できます）',
  embedReset: '変更を戻す',
  embedResetHint: '見本を最初の形に戻す',
  embedEditHint: '文字を書き換えると、スライドが描き直されます。',
  embedPrevious: '前のページ',
  embedNext: '次のページ',
  embedPageOf: '{page} / {pages}',
  embedPreviewLabel: 'ソースから描いたページ',
  embedDrawing: '描いています…',
  embedMoreProblems: 'ほか {count} 件',
  embedDrawFailed: 'このテキストは描けません：{detail}',
}
