import BaseMethods from '@mathjax/src/js/input/tex/base/BaseMethods.js'
import BraketMethods from '@mathjax/src/js/input/tex/braket/BraketMethods.js'
import { Configuration } from '@mathjax/src/js/input/tex/Configuration.js'
import { ConfigurationType, HandlerType } from '@mathjax/src/js/input/tex/HandlerTypes.js'
import ParseMethods from '@mathjax/src/js/input/tex/ParseMethods.js'
import PhysicsMethods from '@mathjax/src/js/input/tex/physics/PhysicsMethods.js'
import { TexConstant } from '@mathjax/src/js/input/tex/TexConstants.js'
import TexParser from '@mathjax/src/js/input/tex/TexParser.js'
import { CharacterMap, CommandMap } from '@mathjax/src/js/input/tex/TokenMap.js'
import type { ParseMethod } from '@mathjax/src/js/input/tex/Types.js'
import '@mathjax/src/js/input/tex/physics/PhysicsConfiguration.js'

/**
 * The `physics` package as every formula reads it (RND-003), beside the packages formulas already
 * had. Two kinds of name are settled here, ahead of both `physics` and `braket`:
 *
 * - The bra-ket commands, which `braket` and `physics` both define. `\bra`, `\ket` and `\ketbra`
 *   are `physics`': their brackets grow with what they hold, and `\bra{a}\ket{b}` joins into one
 *   ⟨a|b⟩. `\braket` reads either way: a first argument with a `|` outside its inner braces is
 *   `braket`'s one-argument form (`\braket{a|b}`), so formulas written for it draw as before;
 *   otherwise a second argument in braces right after the first (no space, not empty) makes it
 *   `physics`' inner product, and `\braket*{a}` alone is `physics`' ⟨a|a⟩.
 * - The names TeX itself defines that `physics` redefines: `\div` stays ÷ (divergence is
 *   `\divergence`), `\Re` and `\Im` stay ℜ and ℑ, and the function names (`\sin`, `\exp`,
 *   `\det` …) stay TeX's, so a formula written before `physics` was there means what it meant.
 *
 * A formula's own `\newcommand` still wins over all of these.
 */

/** A package's parse method by name; one that is gone is a broken MathJax update. */
function method(methods: Record<string, ParseMethod>, name: string): ParseMethod {
  const found = methods[name]
  if (!found) throw new Error(`MathJax has no parse method ${name}`)
  return found
}

/** Whether `group` has a `|` outside any inner braces, as `a|b` does. */
function barAtTop(group: string): boolean {
  let depth = 0
  for (let i = 0; i < group.length; i++) {
    const char = group.charAt(i)
    if (char === '\\') i++
    else if (char === '{') depth++
    else if (char === '}') depth--
    else if (char === '|' && depth === 0) return true
  }
  return false
}

/** The group in braces that starts right at `parser.i`, if it is there and not empty. */
function nextGroup(parser: TexParser, name: string): string | undefined {
  if (parser.string.charAt(parser.i) !== '{') return undefined
  const at = parser.i
  const group = parser.GetArgument(name)
  if (group.trim() !== '') return group
  parser.i = at
  return undefined
}

/** Pushes `tex` as the formula's next part, as `physics` does with what its commands expand to. */
const push = (parser: TexParser, tex: string) =>
  parser.Push(new TexParser(tex, parser.stack.env, parser.configuration).mml())

const braketBraket = method(BraketMethods, 'Braket')
const eitherBraket: ParseMethod = (parser: TexParser, given) => {
  const name = String(given)
  const start = parser.i
  const starred = parser.GetStar()
  const bra = parser.GetArgument(name)
  if (barAtTop(bra)) {
    // `braket`'s own form, read again from its argument.
    parser.i = start
    parser.GetStar()
    return braketBraket(parser, given, '⟨', '⟩', false, Infinity)
  }
  const ket = nextGroup(parser, name)
  if (ket === undefined && !starred) {
    parser.i = start
    return braketBraket(parser, given, '⟨', '⟩', false, Infinity)
  }
  const right = ket ?? bra
  push(
    parser,
    starred
      ? `\\langle{${bra}}\\vert{${right}}\\rangle`
      : `\\left\\langle{${bra}}\\middle\\vert{${right}}\\right\\rangle`,
  )
}

new CommandMap('Koma-bra-ket', {
  bra: method(PhysicsMethods, 'Bra'),
  ket: method(PhysicsMethods, 'Ket'),
  ketbra: method(PhysicsMethods, 'KetBra'),
  braket: eitherBraket,
})

const NAMED_FUNCTIONS = [
  'sin',
  'sinh',
  'arcsin',
  'cos',
  'cosh',
  'arccos',
  'tan',
  'tanh',
  'arctan',
  'csc',
  'sec',
  'cot',
  'coth',
  'exp',
  'log',
  'ln',
] as const
new CommandMap('Koma-tex-functions', {
  ...Object.fromEntries(NAMED_FUNCTIONS.map((name) => [name, method(BaseMethods, 'NamedFn')])),
  det: method(BaseMethods, 'NamedOp'),
  Pr: method(BaseMethods, 'NamedOp'),
})
new CharacterMap('Koma-tex-mo', ParseMethods.mathchar0mo as ParseMethod, { div: '\u00F7' })
new CharacterMap('Koma-tex-mi', ParseMethods.mathchar0mi as ParseMethod, {
  Re: ['\u211C', { mathvariant: TexConstant.Variant.NORMAL }],
  Im: ['\u2111', { mathvariant: TexConstant.Variant.NORMAL }],
})

/** Put before the `braket` package's own names (its priority is 3) and `physics`'. */
Configuration.create('koma-physics', {
  [ConfigurationType.HANDLER]: {
    [HandlerType.MACRO]: ['Koma-bra-ket', 'Koma-tex-functions', 'Koma-tex-mo', 'Koma-tex-mi'],
  },
  [ConfigurationType.PRIORITY]: 2,
})
