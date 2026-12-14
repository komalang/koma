/** Pieces of a fictional deck, written with LF; every line break among them is put in each ending. */
export const PIECES = [
  '===\ntitle: Fictional deck\ntheme: default\n===\n',
  '===\ncss: |\n  page { color: #123; }\n  .note { margin: 0; }\n===\n',
  '---\nlayout: content\nclass: dark\n---\n',
  '+++\n',
  '\n',
  '[title: A fictional result]\n',
  '[subtitle: Made-up numbers]\n',
  '[main:\n  - First point\n  - Second point\n]\n',
  '[col weight=2:\n  Left words\n]\n',
  '[row:\n  [col:\n    Nested\n  ]\n]\n',
  '[box #memo x=10% y=20% w=30%: A memo]\n',
  '[code language=js:\n  const a = 1\n  ; not a comment here\n]\n',
  '[math:\n  E = mc^2\n]\n',
  '```js\nconsole.log(1)\n```\n',
  '$$\na^2 + b^2\n$$\n',
  '"""\nA speaker note\n- with a list\n"""\n',
  'Bare words on the page.\n',
  '; A comment line\n',
  '***\n',
  '[title Koma]\n',
  '[box:\n  unclosed\n',
  '---\nbad: [yaml\n---\n',
  'Words\n\n---\n',
  '[^a]: A footnote.\n',
]

/** The same text with its line breaks written as `ending`. */
export const ended = (text: string, ending: string) => text.replaceAll('\n', ending)
