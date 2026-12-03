/**
 * The LaTeX commands a Beamer reader knows by name (IO-017): characters, marks, spacing left to
 * the theme, overlays, and the commands that would run, define or read something, which are
 * skipped with their arguments and never done.
 */
import type { ImportedRun } from '../ir'
import { argumentsAt, command, group, skipSpace } from './tex-scan'

type Marks = Omit<ImportedRun, 'text'>

/** Characters LaTeX writes as a command with no argument. */
export const SYMBOLS: Record<string, string> = {
  ldots: '…',
  dots: '…',
  textellipsis: '…',
  LaTeX: 'LaTeX',
  TeX: 'TeX',
  textbackslash: '\\',
  textasciitilde: '~',
  textasciicircum: '^',
  textbar: '|',
  textless: '<',
  textgreater: '>',
  textendash: '–',
  textemdash: '—',
  textbullet: '•',
  copyright: '©',
  textcopyright: '©',
  textregistered: '®',
  texttrademark: '™',
  textdegree: '°',
  S: '§',
  P: '¶',
  dag: '†',
  ddag: '‡',
  pounds: '£',
  euro: '€',
  ss: 'ß',
  ae: 'æ',
  AE: 'Æ',
  oe: 'œ',
  OE: 'Œ',
  o: 'ø',
  O: 'Ø',
  aa: 'å',
  AA: 'Å',
  l: 'ł',
  L: 'Ł',
  quad: ' ',
  qquad: ' ',
  and: ', ',
  ' ': ' ',
  ',': ' ',
  ';': ' ',
  ':': ' ',
  '!': '',
  '/': '',
  '-': '',
  '@': '',
  '\\': '\n',
  newline: '\n',
  linebreak: '\n',
  par: '\n',
}

/** Accent commands and the combining mark each puts over or under its letter. */
export const ACCENTS: Record<string, string> = {
  "'": '\u0301',
  '`': '\u0300',
  '^': '\u0302',
  '"': '\u0308',
  '~': '\u0303',
  '=': '\u0304',
  '.': '\u0307',
  u: '\u0306',
  v: '\u030c',
  H: '\u030b',
  c: '\u0327',
  k: '\u0328',
  r: '\u030a',
}

/** Commands whose one argument is shown with a mark. */
export const MARKED: Record<string, Marks> = {
  textbf: { bold: true },
  alert: { bold: true },
  textit: { italic: true },
  emph: { italic: true },
  textsl: { italic: true },
  underline: { underline: true },
  uline: { underline: true },
  sout: { strike: true },
  st: { strike: true },
}

/** Switches that mark the rest of their group (`{\bf …}`). */
export const SWITCHES: Record<string, Marks> = {
  bf: { bold: true },
  bfseries: { bold: true },
  it: { italic: true },
  itshape: { italic: true },
  em: { italic: true },
  sl: { italic: true },
  slshape: { italic: true },
}

/** Commands whose argument is shown as it is, without a mark Koma has. */
export const PLAIN = new Set([
  'textrm',
  'textsf',
  'textup',
  'textnormal',
  'textmd',
  'textsc',
  'textlf',
  'mbox',
  'hbox',
  'text',
  'structure',
])

/** Spacing and type size, left to the theme: how many groups each takes. */
export const LAYOUT: Record<string, number> = {
  vspace: 1,
  hspace: 1,
  vskip: 0,
  hskip: 0,
  vfill: 0,
  hfill: 0,
  centering: 0,
  raggedright: 0,
  raggedleft: 0,
  tiny: 0,
  scriptsize: 0,
  footnotesize: 0,
  small: 0,
  normalsize: 0,
  large: 0,
  Large: 0,
  LARGE: 0,
  huge: 0,
  Huge: 0,
  smallskip: 0,
  medskip: 0,
  bigskip: 0,
  noindent: 0,
  indent: 0,
  strut: 0,
  null: 0,
  relax: 0,
  protect: 0,
  nobreak: 0,
  allowbreak: 0,
  phantom: 1,
  hphantom: 1,
  vphantom: 1,
  setlength: 2,
  addtolength: 2,
  usebeamercolor: 1,
  usebeamerfont: 1,
  label: 1,
  normalfont: 0,
  rmfamily: 0,
  sffamily: 0,
  upshape: 0,
  mdseries: 0,
}

/** Beamer's overlay commands, flattened to what the last step shows: groups taken, group kept. */
export const OVERLAYS: Record<string, [number, number]> = {
  only: [1, 0],
  uncover: [1, 0],
  visible: [1, 0],
  onslide: [1, 0],
  alt: [2, 0],
  temporal: [3, 1],
  invisible: [1, -1],
  pause: [0, -1],
}

/** Commands that would run, define or read something: never done, always said. */
export const PROGRAM = new Set([
  'input',
  'include',
  'includeonly',
  'InputIfFileExists',
  'IfFileExists',
  'write',
  'closein',
  'closeout',
  'immediate',
  'openin',
  'openout',
  'read',
  'catcode',
  'def',
  'gdef',
  'edef',
  'xdef',
  'let',
  'newcommand',
  'renewcommand',
  'providecommand',
  'DeclareRobustCommand',
  'NewDocumentCommand',
  'newenvironment',
  'renewenvironment',
  'csname',
  'expandafter',
  'directlua',
  'luaexec',
  'ShellEscape',
  'usepackage',
  'RequirePackage',
  'lstinputlisting',
  'inputminted',
  'verbatiminput',
])

/**
 * Where a command that runs or defines something ends: its arguments are skipped, so a body it
 * would define is never read as text. `\def\x#1{…}` skips to the end of its body.
 */
export function skipProgram(source: string, name: string, end: number): number {
  if (/^[gex]?def$/.test(name)) {
    const body = source.indexOf('{', end)
    return body < 0 ? source.length : (group(source, body)?.end ?? source.length)
  }
  if (/^(?:write|read|openin|openout|closein|closeout)$/.test(name)) {
    // A stream number, then what is written or the file opened, up to the end of its group or line.
    const number = end + (/^\s*-?\d*\s*=?\s*/.exec(source.slice(end))?.[0].length ?? 0)
    const written = group(source, number)
    if (written) return written.end
    const line = source.indexOf('\n', number)
    return line < 0 ? source.length : line
  }
  if (name === 'catcode') {
    const line = source.indexOf('\n', end)
    return line < 0 ? source.length : line
  }
  if (name === 'let')
    return end + (/^\s*\\?[^\s=\\]*\s*=?\s*\\?[A-Za-z@]*/.exec(source.slice(end))?.[0].length ?? 0)
  const after = argumentsAt(source, end, 1)
  if (after.groups.length === 0 && (name === 'input' || name === 'include')) {
    // `\input file` names its file up to the next space.
    return end + (/^\s*\S*/.exec(source.slice(end))?.[0].length ?? 0)
  }
  if (/^(?:new|renew|provide)command$|^DeclareRobustCommand$|^NewDocumentCommand$/.test(name)) {
    // The name, the argument count and default, then the body.
    const next = skipSpace(source, after.end)
    const named = source[next] === '\\' ? argumentsAt(source, command(source, next).end, 1) : after
    return argumentsAt(source, named.end, name === 'NewDocumentCommand' ? 2 : 1).end
  }
  if (/environment$/.test(name)) return argumentsAt(source, after.end, 2).end
  return after.end
}
