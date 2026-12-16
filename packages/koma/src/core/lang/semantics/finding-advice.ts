/**
 * How to fix what a finding says, in a few English words for the command line (CLI-001,
 * LANG-018): which element, what to write or change, the numbers when they are known. The app
 * says the same in the interface's language from its message tables; this is the command line's
 * own wording, as its `code detail` is. A finding with one sure source change (`fix`) also says
 * which command makes it: `koma check --write` for a safe fix, `koma check --write --unsafe` for
 * one that may change the meaning (CLI-010).
 */
import { findingFixIsSafe } from '../format/fix-safety'

/** What advice reads from a finding: its code, its detail, and whether it has a sure fix. */
export interface AdvisedFinding {
  code: string
  detail?: string | undefined
  fix?: unknown
  /** Whether its fix keeps the meaning, when it differs from its code's (CLI-010). */
  safe?: boolean | undefined
  /** The hints said with it, so the advice does not say them again. */
  hints?: readonly string[] | undefined
}

/** The attribute a detail names first, as `style: …`, `figure src` or `line x2` do. */
function attributeOf(detail: string): string {
  const [first = detail, second] = detail.split(/[\s:]+/)
  return (first === 'figure' ||
    first === 'image' ||
    first === 'table' ||
    first === 'line' ||
    first === 'curve') &&
    second
    ? second
    : first
}

/** What a value of each attribute is written as, for `bad-value`. */
const VALUE_FORMS: Record<string, string> = {
  step: 'a whole number from 1, as step=2',
  rotate: 'a number of degrees, as rotate=15',
  marker: 'one emoji or symbol, or none',
  dir: 'dir=rtl or dir=ltr',
  slot: 'a name of letters, digits, _ and -',
  src: 'the path of the file, as src=figs/plot.svg',
  style: 'CSS declarations in quotes, as style="color: red"',
  paginate: 'true or false',
  skip: 'true or false',
  duration: 'minutes and seconds, as duration: 1:30',
  'total-duration': 'minutes and seconds, as total-duration: 20:00',
  type: 'slide, article or poster, as type: article',
  f: 'a formula in quotes, as f="x -> sin(x)", using only the functions it knows and those under functions:',
  domain: 'a list of the left and right constant expressions, as domain=(-pi, pi)',
  range: 'a list of the bottom and top values, as range=(0, 1)',
  fill: 'a colour role or a CSS colour, as fill=primary or fill="rgba(37, 99, 235, 0.2)"',
  'fill-opacity': 'a number from 0 to 1, as fill-opacity=0.3',
  baseline: 'a finite constant expression, as baseline=0',
  stroke: 'stroke=none, for the fill alone',
  crop: 'a list of four percentages or 0, top, right, bottom and left, as crop=(0, 0, 10%, 0)',
  widths: 'a list of positive numbers, one for each column, as widths=(1, 3, 2)',
  points: 'a list of two or more points, each (x, y) in px, as points=((0, 0), (100, 50))',
  functions: 'a mapping of heads to formulas, as rc(t): 0.5*(1-cos(2*pi*t))',
}

const ADVICE: Record<
  string,
  /** `fix` is the command that makes the finding's fix, or '' when it has none. */
  (detail: string, fix: string, hints: readonly string[]) => string | undefined
> = {
  'large-picture': () =>
    'nothing has to change; to make the deck lighter, redraw the image with its longest side at most 3840 px, or insert it again in the app, which does so',
  'animation-static': () => 'nothing to change; export to HTML or present to keep the animation',
  'font-unavailable': () => 'install the font, or use sans or mono',
  'csv-uneven': () => 'give every row of the file as many cells as its first row',
  'chart-not-number': (d) =>
    `write each value of a chart as a number, as 12, -0.5 or 1e3, without separators or units${d ? ` (${d})` : ''}`,
  'chart-data-conflict': (d) =>
    `give a chart its data one way: the CSV in its body, src or f${d ? `; it writes ${d}` : ''}`,
  'chart-no-data': () => 'write the chart’s data: a header row and at least one row of values',
  'unknown-tag': (d) =>
    `correct the tag${d ? ` ${d}` : ''} or define it in the theme; start the line with \\ to keep it as text`,
  'custom-layout-unresolved': () =>
    'write the layout’s fields directly under the page, not inside another element or mixed with bare text',
  'complex-title-content': () =>
    'write the title as one paragraph; move lists, tables and elements into [main:]',
  'css-file-unavailable': (d) =>
    `put ${d || 'the file'} in the deck’s folder as UTF-8 text, or correct the path in css:`,
  'misplaced-scoped-block': () => 'write the deck’s CSS under css: in the === settings',
  'misplaced-settings': (_, __, hints) =>
    hints.includes('page-break')
      ? 'write *** for a rule'
      : 'write *** for a rule, or +++ for a page break',
  'dashes-not-rule': (_, fix) => `write *** for a rule${fix ? `; ${fix} does it` : ''}`,
  'presentation-attribute': (d, fix) =>
    `move ${d || 'it'} into style, as style="${d || 'color'}: …"${fix ? `; ${fix} moves it` : ''}`,
  'invalid-unquoted-scalar': (d, fix) =>
    `write the value of ${d || 'the attribute'} in quotes, as ${d || 'src'}="…"${fix ? `; ${fix} adds them` : ''}`,
  'image-body': (_, fix) =>
    `an image has no text; to give it a caption, write it in a [figure: …] with the text after it${fix ? `; ${fix} does it` : ''}`,
  'figure-attribute-ignored': (d) =>
    `remove ${d || 'it'}: a figure takes src, alt and crop from its [image:], and its place, size and look from the figure`,
  'figure-child-unsupported': (d) =>
    `a figure shows an image, chart, diagram, math or code; move ${d ? `the ${d}` : 'it'} out of the figure`,
  'figure-caption-split': (d, fix) =>
    d === 'opening-line'
      ? 'the caption starts on the [figure: line and has no fix; move the words after “[figure:” onto a line of their own after what the figure shows, with the rest: [figure: Before / [image:] / After] becomes [figure: / [image:] / Before / After], / marking a new line'
      : `write the caption in one place, before or after what the figure shows${fix ? `; ${fix} moves it after` : ''}`,
  'role-contrast': () =>
    'choose a role or foreground colour with a contrast ratio of at least 4.5:1',
  'legacy-page-grid': () =>
    'write the grid on page-body, where it divides the body between the header and the footer; koma format --write does it',
  'part-selector-unmatched': (d) => {
    const name = d.split(' ')[0] || 'li'
    const list = ['ul', 'ol', 'dl'].includes(name)
    return list
      ? `${name} is selected only beside + or inside :is(), as p + ${name} { … }; for its items write box li { … }`
      : `select the part inside an element or alone, as box ${['p', 'li', 'h3', 'img', 'th', 'td'].includes(name) ? name : 'p'} { … }; other Markdown names are styled by text classes`
  },
  'radius-on-ellipse': (_, fix) =>
    `remove radius: an ellipse has no corners${fix ? `; ${fix} removes it` : ''}`,
  'shape-border-radius': (_, fix) =>
    `remove border-radius from style; on a rectangle, write the corner as radius=… instead${fix ? `; ${fix} does it` : ''}`,
  'line-no-height': (_, fix) =>
    `remove h and move the ends with x1, y1, x2 and y2${fix ? `; ${fix} removes h` : ''}`,
  'unknown-target': () =>
    'write the id of an element on the same page, as #id after its name, or give the end x and y',
  'line-end-overridden': (d) => `remove ${d || 'the coordinates'}: the connected end is used`,
  'line-points-overridden': (d) => `remove ${d || 'them'}: the line goes through its points`,
  'line-label-content': () =>
    'keep only paragraph text in a line label, or move lists, tables, headings, and elements into a box',
  'label-at-unused': (_, fix) =>
    `this line has no text, so label placement has no effect${fix ? `; ${fix} removes it` : ''}`,
  'tab-indent': (_, fix) =>
    `indent with two spaces per level${fix ? `; ${fix} replaces the tabs` : ''}`,
  'root-outside-math': (d, fix) =>
    `write it in math, as $\\sqrt{${d || '…'}}$${fix ? `; ${fix} does it` : ''}`,
  'delimiter-text-reserved': () => 'remove the text after the marks',
  'unknown-note-attribute': () => 'remove the unknown attribute from the """ line',
  'unknown-memo-attribute': () => 'remove the unknown attribute from the ::: line',
  'notes-time': (d, fix) =>
    `move it into the page’s settings as duration: ${d || 'm:ss'}${fix ? `; ${fix} moves it` : ''}`,
  'flow-over-slots': () => 'write it inside [main: …], or place it with x and y',
  'root-not-container': () => 'an internal error; please report it',
  'not-a-page': () => 'an internal error; please report it',
  'unknown-head': () => 'an internal error; please report it',
  'misplaced-child': () => 'an internal error; please report it',
  'mixed-free-box': () => 'an internal error; please report it',
  'duplicate-id': (d) => `rename one of the two #${d || 'id'}`,
  'bad-size': () =>
    'write size as 16:9, 4:3, a paper size such as A4 landscape, or two lengths such as 1280 x 720',
  'name-without-colon': () =>
    'add “:” to make it an element, as [title:], or write \\[ to keep it as text',
  'missing-colon': (_, fix) =>
    `add “:” at the end of the tag, or start the line with \\ to keep it as text${fix ? `; ${fix} adds the “:”` : ''}`,
  'joined-tag': (d, fix) =>
    `write a space before each #id and class of ${d || 'the tag'}, as [box #id .card:]${fix ? `; ${fix} writes them` : ''}`,
  'bare-word': (d) => `write it as key=value, or remove ${d || 'it'}`,
  'unknown-attribute': (d) =>
    `check the spelling of ${d || 'the attribute'}; to keep it as your own, write it as data-${d || 'name'}`,
  'group-attribute': (d) =>
    `remove ${d || 'it'}, or write it on an element inside the group; a group takes only #id, classes, step and step-effect`,
  'empty-group': () => 'put elements in the group, or remove it',
  'reserved-setting': () => 'remove the koma: line',
  'unsupported-declaration': () => 'write the deck’s CSS under css: in the === settings',
  'citation-unsupported': () => 'use a footnote [^label] for now',
  'empty-span': () =>
    'write text inside the brackets, such as [answer]{.blank} or [\\_\\_\\_\\_]{.blank} for an answer blank',
  'deep-heading': (_, fix) =>
    `write the heading with one #; it is drawn the same${fix ? `; ${fix} does it` : ''}`,
  'empty-definition': () => 'remove this line',
  'unknown-class': () => 'use .chip, or name the class in the deck’s css:',
  'unclosed-element': () => 'close it with ] at the same indentation',
  'stray-close-line': () => 'remove the ], or write \\] to keep it as text',
  'unclosed-fence': (d) => `close it with ${d || 'the opening marks'} on a line of its own`,
  'duplicate-slot': (d) =>
    `keep one ${d ? `[${d}]` : 'of them'}, or give the other a position with x, y, w and h`,
  'theme-slot-no-geometry': (d) =>
    `give ${d ? `the ${d} sample` : 'the sample'} x, y, w and h in % or px`,
  'theme-slot-duplicate': () => 'remove this sample, or rename its frame',
  'type-not-set': () =>
    'this deck is drawn as slides; for a document write type: article, for a poster type: poster, or type: slide to keep slides on paper',
  'type-unused-feature': (d) =>
    `nothing has to change; a document or a poster keeps ${d === 'notes' ? 'the notes' : d === 'step' ? 'step' : d ? `${d}:` : 'it'} without using it, for when the deck is slides again`,
  'theme-layouts-unused': () =>
    'nothing has to change; Koma does not read this folder. Define layouts in theme.koma; you may remove the folder',
  'duplicate-attribute': (d) => `keep one ${d || 'of them'}; the first one written is used`,
  'missing-unit': (d) => `write ${d || 'the length'} with % or px, as ${d || 'w'}=40%`,
  // A line's ends are points of the page, in px only (LANG-004, INS-004).
  'bad-unit': (d) =>
    /^[xy][12]$/.test(d ?? '')
      ? `write ${d} in px, as ${d}=400px`
      : `write ${d || 'the length'} in % or px, as ${d || 'w'}=40%`,
  'zero-size': (d) => `give ${d || 'it'} a size above 0, or remove ${d ? `${d}=` : 'it'}`,
  'bad-weight': () => 'write weight as a positive number, as weight=2',
  'split-unresolved': () =>
    'give the parent a height (h), or a frame that has one, so its rows can share it',
  'text-marker': () =>
    'write one emoji or symbol, as marker=⇒, or none; write a heading as a definition list: the term on one line, then “: ” and the text',
  'bad-value': (d) => {
    const name = attributeOf(d)
    const form = VALUE_FORMS[name]
    return form ? `write ${name} as ${form}` : `correct the value of ${name || 'the attribute'}`
  },
  'step-css-motion-not-exported': () =>
    'CSS motion is omitted from PowerPoint; use step-effect to animate it there',
  'step-effect-unused': (detail) =>
    detail === 'shared-step'
      ? 'the element appears together with its parent; choose the effect on the parent or give this element a later step'
      : 'set a step on this element or a descendant to use its entrance effect',
  'unsupported-rotation': () =>
    'remove r, or rotate an element directly under the page with no elements inside',
  'duplicate-footnote': (d) => `remove or rename one of the two [^${d || 'label'}]`,
  'unknown-layout': () => 'use cover, section, content, blank or a layout the theme defines',
  'slot-not-in-layout': () =>
    'choose a layout with this frame, place the element with x and y, or use another element',
  'unclosed-settings': () => 'close them with the line that opened them, === or ---',
  'bad-yaml': (_, __, hints) =>
    `correct the YAML: key: value per line, indented with spaces${hints.includes('quote-colon') ? '' : '; quote a value holding “:”'}`,
  'bad-setting-line': () => 'write it as key: value',
  'duplicate-setting': (d) => `keep one ${d ? `${d}:` : 'of them'}`,
  'setting-out-of-scope': (d) => `move ${d ? `${d}:` : 'it'} to the === settings at the top`,
  'unknown-setting': (d) => `correct the spelling of ${d ? `${d}:` : 'the setting'}, or remove it`,
  'setting-not-applied': (d) =>
    d === 'logo-alt'
      ? 'write logo: with the image, or remove logo-alt:'
      : `remove ${d ? `${d}:` : 'it'} from the page; it is not applied per page yet`,
  'missing-logo-alt': () =>
    'write logo-alt: "what the logo says", or logo-alt: "" if it is decoration',
  'unclosed-notes': () => 'close the notes with """ on a line of its own',
  'unclosed-memo': () => 'close the memo with ::: on a line of its own',
  // Found as the deck is drawn or exported.
  'missing-picture': (d) =>
    `put ${d || 'the image'} where the deck refers to it, or correct the path`,
  'diagram-error': () => 'correct the diagram’s source; the detail says where it fails',
  'math-error': () => 'correct the TeX; the detail says what it cannot read',
  'text-font': () => 'install the font, or use sans or mono',
  overflow: (d) =>
    d.startsWith('split')
      ? 'give the split’s parent more room with h, or shorten the text above it'
      : `make ${d || 'the box'} larger with w and h, or shorten its text`,
  'column-overflow': () =>
    'shorten the content, reduce the space after an item, or move items to a new page with +++',
  'column-fill-unused': () =>
    'give the columns a height, in a page, a slot or with h, or remove column-fill',
  'text-overlap': (d) => {
    const target = /overlaps (.+)$/.exec(d)?.[1]
    return `shorten the text, or move its box up, so it ends above ${target ?? 'it'}`
  },
  'font-weight-unavailable': (d) => {
    const drawn = /drawn at (\d+)$/.exec(d)?.[1]
    return `write font-weight: ${drawn ?? 'a weight the font has'}, or choose a weight in Format`
  },
  'long-marker': () => 'widen the callout with w, or write marker=none',
  'table-resource': () => 'put the table file in the deck’s folder, or correct src',
  'theme-folder': () => 'put the theme folder next to the deck, or correct theme:',
  'package-resources-unchecked': () => 'run koma check --layout to check them',
}

/** How to fix the finding, or undefined when its words already say it or none is known. */
export function findingAdvice(finding: AdvisedFinding): string | undefined {
  return ADVICE[finding.code]?.(
    finding.detail?.trim() ?? '',
    finding.fix === undefined
      ? ''
      : findingFixIsSafe(finding)
        ? 'check --write'
        : 'check --write --unsafe',
    finding.hints ?? [],
  )
}
