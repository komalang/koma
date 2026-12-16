import type { FindingWordKey, SayFinding } from '../core/findings/words'
import type { Locale } from './words'

/**
 * The words the try-it embeds say findings in (EMB-001, LANG-018): the same as KomaDocs' messages,
 * which a test keeps them equal to, carried here so the embeds need nothing of the app.
 */
export const FINDING_WORDS: Readonly<Record<Locale, Readonly<Record<FindingWordKey, string>>>> = {
  en: {
    animationStaticTitle:
      'Animations are left out of this still output. Nothing to change; to keep them, export to HTML or present.',
    badFormulaNameTitle:
      'The formula uses {identifier}, which is not defined. Define it under functions: or correct the name.',
    badFormulaTitle: 'The formula cannot be read. Correct it.',
    badUnitTitle: 'This unit is not accepted, so the length is not used. Use % or px.',
    badValueTitle: 'The value of {name} is not accepted. Correct the value.',
    badWeightTitle:
      'weight must be a positive number, so this region is laid out as 1. Use a positive number.',
    bareWordTitle:
      'A word without “=” has no meaning in a tag, so it is kept as written and does nothing. Write it as key=value, such as dir=rtl, or remove it.',
    chartDataConflictTitle:
      'The chart’s data is written more than one way, so none is drawn. Keep one of the CSV in its body, src and f.',
    chartNoDataTitle:
      'The chart has no data to draw. Write a header row and rows of values under it.',
    chartNotNumberTitle:
      'A value of the chart is not a number, so it is drawn as a missing point. Write numbers without separators or units, as 1234 or 0.12.',
    citationUnsupportedTitle:
      'Citations [@key] are not supported yet and are shown as written. Use a footnote [^label] for now.',
    complexTitleContentTitle:
      'The title holds paragraphs, lists, tables or elements, so all of it is drawn as flowing text. Write a title as one paragraph, which may hold emphasis, links, code, line breaks and inline math.',
    cssFileUnavailableTitle:
      'A style sheet named in css: could not be read, so the document is drawn without it. Check that the file is in the document’s folder.',
    csvUnevenTitle:
      'Rows in the table file have different numbers of columns, so missing cells are left empty. Give every row as many cells as the first row.',
    dashesNotRuleTitle:
      'A line of --- is shown as written: it is not a rule. Write *** for a rule.',
    deepHeadingTitle:
      'A heading with two # or more is drawn as one with a single #. Write every heading with one #.',
    delimiterTextReservedTitle:
      'Text after ===, --- or +++ on this line has no meaning and does nothing. Remove it.',
    duplicateAttributeTitle:
      'The same attribute is written twice; only the first is used. Keep one of them.',
    duplicateFootnoteTitle:
      'Footnote [^{label}] is defined twice on this page. Remove one of them.',
    duplicateIdTitle: 'The same #id appears twice in this document. Rename one of them.',
    emptyDefinitionTitle: 'This colon has no description. Remove the line.',
    emptyGroupTitle: 'This group holds nothing. Remove it, or put elements in it.',
    emptySpanTitle:
      'Brackets with no text inside are not a span and are shown as written. For an answer blank, write text inside, such as [answer]{.blank} or [\\_\\_\\_\\_]{.blank}.',
    figureAttributeIgnoredTitle:
      'A figure takes src, alt and crop from its [image:], and its place, size, id and look from the figure, so {name} here has no effect. Remove it, or move it where it counts.',
    figureCaptionSplitTitle:
      'A figure’s caption is written in one place, before or after what it shows, so this figure is not shown. Move the caption text together.',
    figureCaptionSplitOpeningLineTitle:
      'A figure’s caption is written in one place, before or after what it shows, so this figure is not shown. This caption starts on the [figure: line, so move it by hand: put the words after “[figure:” on a line of their own after what the figure shows, with the rest. For example, [figure: Before / [image:] / After] becomes [figure: / [image:] / Before / After] (each / is a new line).',
    figureChildUnsupportedTitle:
      'A figure shows an image, chart, diagram, math or code, so the {name} is not shown. Move it out of the figure.',
    flowOverFramesTitle:
      'This flows inside the page’s padding, which overlaps a frame written on this page. Put it inside [main:] to go into the body frame.',
    fontUnavailableTitle:
      'A font the document names is not on this device, so another font is used. Install it, or use sans or mono.',
    groupAttributeTitle:
      'A group takes only an #id, classes, step and step-effect. The attribute {name} has no effect. Remove it, or write it on an element inside the group.',
    hintDeckSettings:
      'Settings for the whole document go in the === settings at the top of the file.',
    hintPageBreak: 'Page breaks are +++.',
    hintQuoteColon: 'A value that holds “:” is put in quotes, as in title: "Part 1: Start".',
    imageBodyTitle:
      'An image has no text: what is written in it is kept and not drawn. To give it a caption, write it in a [figure:] with the text after it.',
    invalidUnquotedScalarTitle:
      'The value of {name} is text, which is written in quotes. It is read as the same text; add the quotes.',
    labelAtUnusedTitle:
      'This line has no text, so label placement has no effect. Remove label-at and label-side.',
    layoutBadSize:
      'The document’s size cannot be read, so the default size is used. Write it as 16:9 or similar.',
    layoutBadTime:
      'A planned time is written as minutes and seconds, such as 1:30, so this one is not counted. Correct the value.',
    layoutBadValue:
      'This setting’s value is not accepted, so it is not applied. Correct the value.',
    layoutBadYaml:
      'These settings cannot be read, so none of them is applied. Write one name: value per line.',
    layoutCustomUnresolved:
      'This page’s own layout could not be fully applied. Write the layout’s fields directly under the page, not inside another element or among bare text.',
    layoutDuplicateSetting: 'The same setting is written twice. Keep one of them.',
    layoutDuplicateSlot:
      'This page fills the same frame twice, so both are drawn on top of each other. Give one a position, or keep one.',
    layoutMissingAlt:
      'The logo has no alternative text. Write logo-alt, or "" if it is decoration.',
    layoutReservedSetting: 'The koma setting is reserved and does nothing. Remove this line.',
    layoutSettingNotApplied:
      'This setting has no effect without the setting it goes with. Write that setting or remove this one.',
    layoutSettingOutOfScope:
      'This setting is for the whole document and cannot be set on a page. Move it to the === settings.',
    layoutSlotNotInLayout:
      'This page’s layout has no frame for this element. Choose a layout that has it, or use another element.',
    layoutUnknownLayout:
      'This theme has no layout by this name, so the page is laid out as content. Use cover, section, content, blank or a layout the theme defines.',
    layoutUnknownSetting:
      'There is no setting by this name, so it is kept as written and does nothing. Correct its spelling or remove it.',
    layoutUnsupportedSetting:
      'This line is not in the form of a setting, so it is not read. Write it as name: value.',
    legacyPageGridTitle:
      'A grid on page no longer applies: write it on page-body, or run koma format --write.',
    lineEndOverriddenTitle:
      'This end is connected to an element, so its x and y have no effect. Remove them, or remove the connection to place the end yourself.',
    lineLabelContentTitle:
      'Only paragraph text is drawn as a line label. Move lists, headings, tables, images, or child elements into a box.',
    lineNoHeightTitle:
      'A line goes from one end to the other and has no height, so h has no effect. Remove it, or move the ends with x1, y1, x2 and y2.',
    linePointsOverriddenTitle:
      'This line goes through the points written in points, so its x1, y1, x2, y2, connections and route have no effect. Remove them, or remove points.',
    lookAttributeTitle:
      'How an element looks goes in its class or its style, not in an attribute, so {name} has no effect. Move it into style.',
    misplacedSettingsTitle:
      'Page settings (---) go only before the page’s content, so this line is not shown. Write *** for a rule, or +++ for a page break.',
    joinedTagTitle:
      'Since Koma 0.2 a tag’s name, #id and classes are separate words, so this element is not shown. Write a space before each #id and class: [box #id .card:].',
    missingColonTitle:
      'Written as an element without its “:”, so this is not shown. Add “:” at the end of the tag to make it an element, or start the line with \\ to keep it as text.',
    missingUnitTitle: 'This length has no unit, so it is not used. Write % or px.',
    notesTimeTitle:
      'This line looks like the page’s planned time, but notes are not read as time. Move it into the page’s settings as duration: {time}.',
    noticeAt: '{place}: {notice}',
    noticeDetails: ' Details: {detail}',
    partSelectorUnmatchedTitle:
      '{name} here selects nothing, so the rule is left out. Write box li, li or p + ul.',
    placeDeckSettings: 'Document settings (===), line {line}',
    placeLine: 'Line {line}',
    placePage: 'Slide {page}, line {line}',
    placePageSettings: 'Slide {page} settings (---), line {line}',
    radiusOnEllipseTitle: 'An ellipse has no corners, so radius has no effect. Remove it.',
    roleContrastTitle:
      'The automatic text colour has low contrast. Set the role colour or its foreground.',
    rootOutsideMathTitle:
      'A √ in text is drawn as the sign alone, without the line over what it takes. Write it in math: $\\sqrt{…}$.',
    rotationUnsupported:
      'Rotation is supported for page-level elements without nested elements, except footers, so r is not applied here. Remove r.',
    scopedBlockReservedTitle:
      '::: blocks have no use and are not applied; this one is kept as written. Write the document’s CSS under css: in the === settings.',
    settingsProblemLine: 'Line {line}: {detail}',
    shapeBorderRadiusTitle:
      'A shape’s corners are set by radius alone, so border-radius in style has no effect. Remove it; on a rectangle, write radius=… instead.',
    splitUnresolvedTitle:
      'A [row:] inside a parent with no set height cannot share that height, so its rows are stacked in order. Give the parent a height.',
    stepCssMotionNotExportedTitle:
      'This CSS motion is omitted from PowerPoint. Use step-effect to animate it there.',
    stepEffectSharedTitle:
      'This element appears with its parent. Set the effect on the parent or give this element a later step.',
    stepEffectUnusedTitle:
      'This entrance effect has no step. Give this element or a descendant a step to use it.',
    strayCloseLineTitle: 'This ] closes nothing. Remove it, or write \\] to keep it as text.',
    tabIndentTitle:
      'This line is indented with a tab, so it is read as text, not as an element. Indent elements with two spaces per level.',
    textMarkerTitle:
      'A callout’s icon is one emoji or symbol, so this text is drawn as 💡. Choose an emoji or symbol, or write a heading as a definition list: the term on one line, then “: ” and the text.',
    themeLayoutsUnusedTitle:
      'Koma does not use the theme’s layouts folder. Nothing has to change; define layouts in theme.koma.',
    themeSlotDuplicateTitle:
      'This frame is already defined by an earlier sample on this page, so this one is not used. Remove it or rename its frame.',
    themeSlotUnplacedTitle:
      'This sample defines no layout frame. Write a position and size for theme frames (x, y, w and h in % or px).',
    treeShapeTitle: 'An internal error occurred while reading this. Please report it as a bug.',
    typeNotSetTitle:
      'This document is drawn as slides on paper. For an article write type: article; for a poster, type: poster. Write type: slide to keep slides.',
    typeUnusedFeatureTitle:
      'A document or a poster keeps this without using it: notes, steps, skipping and planned times are for slides. Nothing has to change.',
    unclosedBoxTitle:
      'This element is not closed, so it is not shown. Close it with ] at the same depth.',
    unclosedFenceTitle:
      'This code or math block is not closed. Close it with the same marks that opened it.',
    unclosedMemoTitle:
      'This memo is not closed with :::, so everything up to the next page break is read as the memo and not shown on the page. Close it with :::.',
    unclosedNotesTitle:
      'These notes are not closed with """, so everything up to the next page break is read as notes and not shown on the page. Close them with """.',
    unclosedSettingsTitle:
      'These settings are not closed, so they are not read. Close them with the line that opened them, === or ---.',
    unknownAttributeTitle:
      'Koma has no attribute {name}, so it is kept as written and does nothing. Check its spelling; to keep it as your own attribute, write it as data-{name}.',
    unknownClassTitle:
      'No style sheet draws this class, so the text is drawn as it is. Use .chip, or style the class in the document’s css:.',
    unknownMemoAttributeTitle: 'This attribute is unknown on a memo’s opening line. Remove it.',
    unknownNameTextTitle:
      'A bracketed line holding only an element name is shown as text. Add “:” to make it an element, as in [title:].',
    unknownNoteAttributeTitle:
      'This attribute is unknown on a speaker note opening line. Remove it.',
    unknownTagTitle:
      'Unknown element, drawn as a plain box. Correct the tag name or define it in the theme; to keep this line as text, start it with \\.',
    unknownTargetTitle:
      'A line connects elements on its own page, and there is none here with this id, so the line is not drawn. Write the id of an element on this page, or give the end x and y.',
    unsupportedDeclarationTitle:
      'This named ::: block is not supported yet. It is kept as written but not applied. Write the document’s CSS under css: in the === settings.',
    zeroSizeTitle: 'A width or height is 0. Write a size, or remove the attribute.',
  },
  ja: {
    animationStaticTitle:
      '静止した出力のため、アニメーションを外しました。直す必要はありません。動きを残すなら、HTML に書き出すか発表してください。',
    badFormulaNameTitle:
      '式の {identifier} は定義されていません。functions: で定義するか、名前を直してください。',
    badFormulaTitle: '式を読めません。式を直してください。',
    badUnitTitle: 'この単位は使えないので、この長さは使いません。% か px にしてください。',
    badValueTitle: '属性 {name} の値は使えません。値を直してください。',
    badWeightTitle:
      'weight は正の数でなければならないため、この領域は 1 として並べます。正の数にしてください。',
    bareWordTitle:
      'タグの「=」のない語は意味を持たないため、書いたまま残り、何もしません。dir=rtl のように key=value で書くか、消してください。',
    chartDataConflictTitle:
      'グラフのデータが 2 通り以上に書かれているため、どれも描きません。本文の CSV、src、f のうち 1 つにしてください。',
    chartNoDataTitle:
      'グラフに描くデータがありません。見出しの行と、その下に値の行を書いてください。',
    chartNotNumberTitle:
      'グラフの値に数でないものがあるため、欠けた点として描きました。桁区切りや単位を付けずに 1234、0.12 のように書いてください。',
    citationUnsupportedTitle:
      '引用の記法 [@key] は未対応で、書いたまま表示されます。当面は脚注 [^label] を使ってください。',
    complexTitleContentTitle:
      'タイトルに段落・リスト・表・要素が入っているので、すべてを本文の流れとして描きます。タイトルには、強調・リンク・コード・改行・文中の数式を含む 1 つの段落だけを書いてください。',
    cssFileUnavailableTitle:
      'css: で指定したスタイルシートを読めなかったため、それを使わずに描いています。ファイルが資料のフォルダーにあるか確認してください。',
    csvUnevenTitle:
      '表のファイルの行で列の数がそろわないため、足りない所を空欄にしました。どの行も 1 行目と同じ数の項目にしてください。',
    dashesNotRuleTitle:
      '--- だけの行は書いたまま表示し、罫線にはなりません。罫線には *** を書いてください。',
    deepHeadingTitle:
      '# を 2 つ以上書いた見出しは、# 1 つの見出しと同じに描かれます。見出しは # 1 つで書いてください。',
    delimiterTextReservedTitle:
      '区切りの記号（===・---・+++）の後ろの文字は意味を持たず、何もしません。消してください。',
    duplicateAttributeTitle:
      '同じ属性が 2 回書かれています。最初のものだけが効きます。1 つにしてください。',
    duplicateFootnoteTitle:
      '脚注 [^{label}] が同じページで 2 回定義されています。どちらかを消してください。',
    duplicateIdTitle: '同じ #id がこの資料に 2 つあります。どちらかを別の名前にしてください。',
    emptyDefinitionTitle: 'コロンの後に説明がありません。この行を削除します。',
    emptyGroupTitle: '中身のないグループです。消すか、要素を入れてください。',
    emptySpanTitle:
      '中に文字のない角括弧は文中の属性にならず、書いたまま表示されます。解答欄は、[答え]{.blank} や [\\_\\_\\_\\_]{.blank} のように中に文字を書いてください。',
    figureAttributeIgnoredTitle:
      '図は src・alt・crop を中の [image:] から、位置・大きさ・id・見た目を図から取ります。ここの {name} は効きません。消すか、効く所へ移してください。',
    figureCaptionSplitTitle:
      '図のキャプションは、写すものの前か後ろの 1 か所に書きます。この図は表示しません。キャプションの文をまとめてください。',
    figureCaptionSplitOpeningLineTitle:
      '図のキャプションは、写すものの前か後ろの 1 か所に書きます。この図は表示しません。このキャプションは [figure: の行から始まるため、自動では直せません。「[figure:」の後の文を、写すものの後ろの行へ移し、残りの文と並べてください。例：[figure: 前半 / [image:] / 後半] を [figure: / [image:] / 前半 / 後半] にします（/ は改行）。',
    figureChildUnsupportedTitle:
      '図に入れられるのは画像・グラフ・図式・数式・コードです。{name} は表示しません。図の外へ出してください。',
    flowOverFramesTitle:
      'ページの余白の内側に流れ、このページに書いた枠と重なります。本文の枠に入れるには [main:] の中に書いてください。',
    fontUnavailableTitle:
      '資料が名前で書いた書体がこの端末にないため、代わりの書体で描きました。書体を入れるか、sans・mono を使ってください。',
    groupAttributeTitle:
      'グループには #id、クラス、step、step-effect だけを書けます。属性 {name} は効きません。消すか、中の要素に書いてください。',
    hintDeckSettings: '資料全体の設定は、ファイル冒頭の === の設定に書きます。',
    hintPageBreak: '改ページは +++ です。',
    hintQuoteColon: '「:」を含む値は、title: "第1部: はじめに" のように引用符で囲みます。',
    imageBodyTitle:
      '画像は文字を持ちません。中に書いた文字は保ち、描きません。キャプションにするなら、[figure:] で包み、画像の後に書いてください。',
    invalidUnquotedScalarTitle:
      '属性 {name} の値は文字列で、二重引用で囲んで書きます。同じ文字列として読みます。引用符を付けてください。',
    labelAtUnusedTitle:
      'この線には本文がないので、ラベルの場所は効きません。label-at と label-side を消してください。',
    layoutBadSize:
      '資料の size を読めないので、既定の大きさで描きます。16:9 などの形で書いてください。',
    layoutBadTime:
      '予定時間は 1:30 のように分と秒で書きます。この値は数えません。値を直してください。',
    layoutBadValue: 'この設定の値は使えないので、当てはめません。値を直してください。',
    layoutBadYaml:
      'この設定は読めないため、どれも当てはめません。1 行に 1 つずつ「名前: 値」の形で書いてください。',
    layoutCustomUnresolved:
      'このページの独自のレイアウトを、すべては当てはめられません。レイアウトの枠の要素は、別の要素の中や裸の文字の間ではなく、ページ直下に書いてください。',
    layoutDuplicateSetting: '同じ設定が 2 回書かれています。1 つだけにしてください。',
    layoutDuplicateSlot:
      'このページで同じ枠を 2 回使っていて、同じ位置に重なって描かれます。位置を書くか、1 つにしてください。',
    layoutMissingAlt: 'ロゴに代替テキストがありません。logo-alt を書いてください（飾りなら ""）。',
    layoutReservedSetting: 'koma は予約された設定で、何もしません。この行を消してください。',
    layoutSettingNotApplied:
      'この設定は、組になる設定がないため効きません。組になる設定を書くか、消してください。',
    layoutSettingOutOfScope:
      'この設定は資料全体のもので、ページには書けません。=== の設定に移してください。',
    layoutSlotNotInLayout:
      'このページのレイアウトに、この要素の枠はありません。その枠のあるレイアウトを選ぶか、別の要素にしてください。',
    layoutUnknownLayout:
      'このテーマにこの名前のレイアウトはないので、ページは content のレイアウトで並べます。cover・section・content・blank か、テーマが定義するレイアウトの名前にしてください。',
    layoutUnknownSetting:
      'この名前の設定はないため、書いたまま残し、何もしません。綴りを直すか、消してください。',
    layoutUnsupportedSetting:
      'この行は設定の形ではないため、読みません。「名前: 値」の形で書いてください。',
    legacyPageGridTitle:
      'page の grid は効きません。page-body に書くか、koma format --write を実行してください。',
    lineEndOverriddenTitle:
      'この端は要素につながっているため、x と y は効きません。消すか、つなぎを外して端の位置を書いてください。',
    lineLabelContentTitle:
      '線のラベルとして描くのは段落の文字だけです。箇条書き・見出し・表・画像・子要素は箱に移してください。',
    lineNoHeightTitle:
      '線は端から端へ引くもので、高さがありません。h は効きません。消すか、端の位置を x1・y1・x2・y2 で変えてください。',
    linePointsOverriddenTitle:
      'この線は points に書いた点を通るため、x1・y1・x2・y2、つなぎ、道筋は効きません。消すか、points を消してください。',
    lookAttributeTitle:
      '見た目はクラスか style に書きます。属性の {name} は効きません。style に移してください。',
    misplacedSettingsTitle:
      'ページの設定（---）はページの内容より前にだけ書けるため、この行は表示しません。罫線には ***、改ページには +++ を書いてください。',
    joinedTagTitle:
      'Koma 0.2 からタグの名前・#id・クラスは別の語に分けて書くため、この要素は表示しません。#id とクラスの前に空白を入れてください：[box #id .card:]。',
    missingColonTitle:
      '要素の形なのに「:」がないため、表示しません。要素にするにはタグの終わりに「:」を、文字として残すには行頭に \\ を書いてください。',
    missingUnitTitle: '長さに単位がないので、使いません。% か px を書いてください。',
    notesTimeTitle:
      'この行はページの予定時間のようですが、ノートは時間として読みません。ページの設定に duration: {time} として移してください。',
    noticeAt: '{place}：{notice}',
    noticeDetails: '詳細：{detail}',
    partSelectorUnmatchedTitle:
      'この {name} は何も選ばないので、規則は効きません。box li、li、p + ul と書きます。',
    placeDeckSettings: '資料の設定（===）・{line}行目',
    placeLine: '{line}行目',
    placePage: 'ページ {page}・{line}行目',
    placePageSettings: 'ページ {page} の設定（---）・{line}行目',
    radiusOnEllipseTitle: '円には角がないので、radius は効きません。消してください。',
    roleContrastTitle:
      '自動で選んだ文字色の明暗比が不足しています。役割色か、その上の文字の色を指定してください。',
    rootOutsideMathTitle:
      '文字の √ は記号として描くだけで、根号の上の線がありません。数式で $\\sqrt{…}$ と書いてください。',
    rotationUnsupported:
      '回転できるのは、フッターを除き、入れ子の要素を含まないページ直下の要素のため、ここでは r を適用しません。r を消してください。',
    scopedBlockReservedTitle:
      '::: のブロックは使い道がなく、適用されません。書いたまま残します。資料の CSS は、=== の設定の css: に書いてください。',
    settingsProblemLine: '{line}行目：{detail}',
    shapeBorderRadiusTitle:
      '図形の角は radius だけで決まり、style の border-radius は効きません。消してください。四角形なら、代わりに radius=… と書きます。',
    splitUnresolvedTitle:
      '高さの決まらない親の中の [row:] は分けられないため、上から順に並べます。親に高さを書いてください。',
    stepCssMotionNotExportedTitle:
      'この CSS の動きは PowerPoint に書き出されません。PowerPoint でも動かすには step-effect を使います。',
    stepEffectSharedTitle:
      'この要素は親と一緒に出現します。親に効果を指定するか、この要素を後の段階にします。',
    stepEffectUnusedTitle:
      'この出現効果が効く段階がありません。この要素かその中の要素に段階を指定します。',
    strayCloseLineTitle:
      'この ] に対応する開きがありません。消すか、文字として残すなら \\] と書いてください。',
    tabIndentTitle:
      'この行はタブで字下げしているため、要素ではなく文字として読みます。要素の字下げは、1 段につき半角空白 2 個にしてください。',
    textMarkerTitle:
      'コールアウトのアイコンは絵文字か記号 1 つなので、この文字は 💡 で描きます。絵文字か記号を選ぶか、見出しは定義リスト（用語を 1 行書き、次の行を「: 」で始めて説明）で書いてください。',
    themeLayoutsUnusedTitle:
      'テーマの layouts フォルダーは、今の Koma では使いません。直す必要はありません。レイアウトは theme.koma で定義してください。',
    themeSlotDuplicateTitle:
      'この枠は同じページの前の見本で定義済みのため、こちらは使われません。消すか、枠の名前を変えてください。',
    themeSlotUnplacedTitle:
      'この見本はレイアウトの枠を定義していません。テーマの枠には位置と大きさを書いてください（x・y・w・h を % か px で）。',
    treeShapeTitle: '内部の処理で問題が起きました。不具合として報告してください。',
    typeNotSetTitle:
      'この資料は紙の大きさのスライドとして描いています。文書なら type: article、ポスターなら type: poster と書いてください。スライドのままなら type: slide と書きます。',
    typeUnusedFeatureTitle:
      '文書とポスターでは、これを残したまま使いません。発表者ノート・step・飛ばす・予定時間はスライドのためのものです。直す必要はありません。',
    unclosedBoxTitle: 'この要素は閉じていないため、表示しません。同じ深さの ] で閉じてください。',
    unclosedFenceTitle:
      'このコードか数式の囲みは閉じていません。開いた記号と同じ記号で閉じてください。',
    unclosedMemoTitle:
      'メモの ::: が閉じていないため、次の改ページまでをメモとして読み、ページには出しません。::: で閉じてください。',
    unclosedNotesTitle:
      'ノートの """ が閉じていないため、次の改ページまでをノートとして読み、ページには出しません。""" で閉じてください。',
    unclosedSettingsTitle:
      'この設定は閉じていないため、読めません。開いた行と同じ === か --- で閉じてください。',
    unknownAttributeTitle:
      'Koma に属性 {name} はないため、書いたまま残り、何もしません。綴りを確かめてください。自分の属性として残すには、data-{name} と書いてください。',
    unknownClassTitle:
      'このクラスを描くスタイルシートがないため、文字はそのまま描かれます。.chip を使うか、資料の css: でこのクラスを書いてください。',
    unknownMemoAttributeTitle: 'メモの開始行に未定義の属性があります。この属性を削除してください。',
    unknownNameTextTitle:
      '要素の名前だけの角括弧の行は、文字として表示します。要素にするには「:」を書いてください（[title:]）。',
    unknownNoteAttributeTitle:
      'ノートの開始行に未定義の属性があります。この属性を削除してください。',
    unknownTagTitle:
      '未定義の要素のため、ふつうのボックスとして表示します。タグ名を直すか、テーマで定義してください。文字として残すには、行頭に \\ を書いてください。',
    unknownTargetTitle:
      '線は同じページの要素どうしをつなぎます。このページにこの id の要素がないため、線を描きません。このページの要素の id を書くか、端の位置を x と y で書いてください。',
    unsupportedDeclarationTitle:
      '名前付きの ::: は未対応の宣言です。書いたまま残りますが、適用されません。資料の CSS は、=== の設定の css: に書いてください。',
    zeroSizeTitle: '幅か高さが 0 です。大きさを書くか、その属性を消してください。',
  },
}

/** Says a finding word in `lang`, filling its `{name}` markers. */
export const sayFinding =
  (lang: Locale): SayFinding =>
  (key, values) =>
    FINDING_WORDS[lang][key].replace(/\{(\w+)\}/g, (marker, name: string) =>
      values && Object.hasOwn(values, name) ? String(values[name]) : marker,
    )
