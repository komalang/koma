/**
 * Inline math as plain text, for where a formula cannot be a picture, such as
 * a run of PowerPoint text (EXP-005): the letters, symbols and operators
 * TeX names as the characters they stand for, what Unicode can raise or
 * lower raised or lowered, fractions as a/b, and anything else as readable
 * as it can be. It is not typesetting: it is so a slide reads as math, not
 * as its source.
 */

const SYMBOLS: Record<string, string> = {
  alpha: 'α',
  beta: 'β',
  gamma: 'γ',
  delta: 'δ',
  epsilon: 'ϵ',
  varepsilon: 'ε',
  zeta: 'ζ',
  eta: 'η',
  theta: 'θ',
  vartheta: 'ϑ',
  iota: 'ι',
  kappa: 'κ',
  lambda: 'λ',
  mu: 'μ',
  nu: 'ν',
  xi: 'ξ',
  pi: 'π',
  varpi: 'ϖ',
  rho: 'ρ',
  varrho: 'ϱ',
  sigma: 'σ',
  varsigma: 'ς',
  tau: 'τ',
  upsilon: 'υ',
  phi: 'ϕ',
  varphi: 'φ',
  chi: 'χ',
  psi: 'ψ',
  omega: 'ω',
  Gamma: 'Γ',
  Delta: 'Δ',
  Theta: 'Θ',
  Lambda: 'Λ',
  Xi: 'Ξ',
  Pi: 'Π',
  Sigma: 'Σ',
  Upsilon: 'Υ',
  Phi: 'Φ',
  Psi: 'Ψ',
  Omega: 'Ω',
  hbar: 'ℏ',
  ell: 'ℓ',
  infty: '∞',
  partial: '∂',
  nabla: '∇',
  approx: '≈',
  sim: '∼',
  simeq: '≃',
  cong: '≅',
  equiv: '≡',
  neq: '≠',
  ne: '≠',
  leq: '≤',
  le: '≤',
  geq: '≥',
  ge: '≥',
  ll: '≪',
  gg: '≫',
  times: '×',
  cdot: '·',
  pm: '±',
  mp: '∓',
  div: '÷',
  to: '→',
  rightarrow: '→',
  leftarrow: '←',
  Rightarrow: '⇒',
  Leftarrow: '⇐',
  leftrightarrow: '↔',
  Leftrightarrow: '⇔',
  mapsto: '↦',
  in: '∈',
  notin: '∉',
  ni: '∋',
  subset: '⊂',
  subseteq: '⊆',
  supset: '⊃',
  cup: '∪',
  cap: '∩',
  emptyset: '∅',
  forall: '∀',
  exists: '∃',
  neg: '¬',
  land: '∧',
  lor: '∨',
  sum: '∑',
  prod: '∏',
  int: '∫',
  oint: '∮',
  propto: '∝',
  dagger: '†',
  ddagger: '‡',
  langle: '⟨',
  rangle: '⟩',
  ldots: '…',
  cdots: '⋯',
  dots: '…',
  circ: '∘',
  bullet: '•',
  degree: '°',
  prime: '′',
  otimes: '⊗',
  oplus: '⊕',
  perp: '⊥',
  parallel: '∥',
  angle: '∠',
  star: '⋆',
  ast: '∗',
  vert: '|',
  lvert: '|',
  rvert: '|',
  Vert: '‖',
  lVert: '‖',
  rVert: '‖',
  mid: '|',
}

/** Commands whose argument is written as it is: words, fonts and named operators. */
const AS_WRITTEN = new Set([
  'text',
  'textrm',
  'textit',
  'textbf',
  'mathrm',
  'mathit',
  'mathbf',
  'mathsf',
  'mathtt',
  'mathcal',
  'mathbb',
  'mathscr',
  'mathfrak',
  'boldsymbol',
  'operatorname',
])

/** Physics commands that are a word or a symbol alone (RND-003). */
const PHYSICS_WORDS: Record<string, string> = {
  Tr: 'Tr',
  Trace: 'Tr',
  tr: 'tr',
  trace: 'tr',
  grad: '∇',
  gradient: '∇',
  divergence: '∇·',
  curl: '∇×',
  laplacian: '∇²',
  cross: '×',
  crossproduct: '×',
  cp: '×',
  vdot: '·',
  dotproduct: '·',
}

/** The physics package's commands written as text (RND-003). */
const PHYSICS_TEXT = new Set([
  ...Object.keys(PHYSICS_WORDS),
  ...'ket bra abs absolutevalue vqty norm pqty bqty Bqty qty quantity vb vectorbold va vectorarrow vu vectorunit dd differential braket innerproduct ip expval ev expectationvalue mel matrixel matrixelement ketbra op dyad outerproduct comm commutator acomm anticommutator pb poissonbracket dv derivative pdv pderivative partialderivative'.split(
    ' ',
  ),
])

/**
 * Every command the physics package defines that TeX itself does not (RND-003). Those without a
 * text form above make the text form lose the formula (EXP-005).
 */
const PHYSICS_ONLY = new Set(
  'Bqty PV Pmqty Probability Res Residue Tr Trace abs absolutevalue acomm acos acosecant acosine acot acotangent acsc admat anticommutator antidiagonalmatrix arccosecant arccosine arccotangent arccsc arcsec arcsecant arcsine arctangent asec asecant asin asine atan atangent bmqty bqty bra braket comm commutator cosecant cosine cotangent cp cross crossproduct csch curl dd derivative determinant diagonalmatrix diffd differential divergence divisionsymbol divsymbol dmat dotproduct dv dyad erf ev eval evaluated expectationvalue exponential expval fderivative fdv flatfrac functionalderivative grad gradient gradientnabla hypcosecant hypcosine hypcotangent hypsecant hypsine hyptangent identitymatrix imaginary imat innerproduct ip ket ketbra laplacian logarithm matrixdeterminant matrixel matrixelement matrixquantity mdet mel mqty naturallogarithm norm op order outerproduct partialderivative paulimatrix pb pderivative pdv pmat pmqty poissonbracket pqty principalvalue pv qall qand qas qassume qc qcc qcomma qelse qeven qfor qgiven qif qin qinteger qlet qodd qor qotherwise qq qqtext qsince qthen qty quantity qunless qusing rank real sPmqty sbmqty secant sech sine smdet smqty spmqty svmqty tangent tr trace va var variation vb vdot vectorarrow vectorbold vectorunit vmqty vnabla vqty vu xmat xmatrix zeromatrix zmat'.split(
    ' ',
  ),
)

/** Commands that only size or place what follows, which plain text has no use for. */
const IGNORED = new Set([
  'left',
  'right',
  'big',
  'Big',
  'bigg',
  'Bigg',
  'bigl',
  'bigr',
  'Bigl',
  'Bigr',
  'displaystyle',
  'textstyle',
  // The old font switches, as `{\rm d}`: their words are written as they are.
  'rm',
  'it',
  'bf',
  'sf',
  'tt',
  'cal',
  'scriptstyle',
  'limits',
  'nolimits',
])

/** A mark set over the character before it. */
const ACCENTS: Record<string, string> = {
  bar: '̄',
  overline: '̅',
  hat: '̂',
  widehat: '̂',
  tilde: '̃',
  widetilde: '̃',
  vec: '⃗',
  dot: '̇',
  ddot: '̈',
  check: '̌',
}

const RAISED: Record<string, string> = {
  '0': '⁰',
  '1': '¹',
  '2': '²',
  '3': '³',
  '4': '⁴',
  '5': '⁵',
  '6': '⁶',
  '7': '⁷',
  '8': '⁸',
  '9': '⁹',
  '+': '⁺',
  '-': '⁻',
  '=': '⁼',
  '(': '⁽',
  ')': '⁾',
  n: 'ⁿ',
  i: 'ⁱ',
}

const LOWERED: Record<string, string> = {
  '0': '₀',
  '1': '₁',
  '2': '₂',
  '3': '₃',
  '4': '₄',
  '5': '₅',
  '6': '₆',
  '7': '₇',
  '8': '₈',
  '9': '₉',
  '+': '₊',
  '-': '₋',
  '=': '₌',
  '(': '₍',
  ')': '₎',
  a: 'ₐ',
  e: 'ₑ',
  o: 'ₒ',
  x: 'ₓ',
  h: 'ₕ',
  k: 'ₖ',
  l: 'ₗ',
  m: 'ₘ',
  n: 'ₙ',
  p: 'ₚ',
  s: 'ₛ',
  t: 'ₜ',
  i: 'ᵢ',
  j: 'ⱼ',
  r: 'ᵣ',
  u: 'ᵤ',
  v: 'ᵥ',
}

/** Marks that read the same raised, as a dagger or a prime does. */
const ALREADY_RAISED = new Set(['†', '‡', '′', '″', '*', '∗', '°'])

/** Spacing commands, as the space they leave. */
const SPACES: Record<string, string> = {
  ',': ' ',
  ';': ' ',
  ':': ' ',
  ' ': ' ',
  '!': '',
  quad: ' ',
  qquad: '  ',
}

/** Characters TeX escapes with a backslash. */
const ESCAPED = new Set(['{', '}', '%', '$', '#', '&', '_', '|'])

/** `text` raised or lowered by `table`, as Unicode can; else marked, in brackets when longer than one. */
function shift(text: string, table: Record<string, string>, mark: '^' | '_'): string {
  const chars = [...text]
  if (chars.length === 0) return ''
  if (chars.every((char) => table[char])) return chars.map((char) => table[char]).join('')
  if (mark === '^' && chars.every((char) => ALREADY_RAISED.has(char))) return text
  return chars.length === 1 ? `${mark}${text}` : `${mark}(${text})`
}

/** A part of a fraction or a root, in brackets when it holds an operation. */
const part = (text: string) =>
  [...text].length > 1 && /[\s+\-−=×·/]/.test(text) ? `(${text})` : text

/**
 * Whether the text form of `tex` does not look as the formula is drawn (EXP-005): a root's bar,
 * a stacked fraction or binomial, a line or brace over or under, an environment, or a raised or
 * lowered part Unicode has no character for.
 */
export function texTextLoses(tex: string): boolean {
  return (
    /\\(?:sqrt|[dt]?frac|p?dv|binom|over|overline|underline|overbrace|underbrace|overset|underset|stackrel|begin)(?![A-Za-z])/.test(
      tex,
    ) ||
    [...tex.matchAll(/\\([A-Za-z]+)/g)].some(
      ([, name]) => !!name && PHYSICS_ONLY.has(name) && !PHYSICS_TEXT.has(name),
    ) ||
    /[\^_]\(/.test(texText(tex))
  )
}

export function texText(tex: string): string {
  let at = 0

  /** The next command's name, at a backslash. */
  const command = (): string => {
    at++
    const word = /^[A-Za-z]+/.exec(tex.slice(at))?.[0]
    const name = word ?? tex.charAt(at)
    at += name.length
    return name
  }

  /** One argument: a group in braces, or the next single thing. */
  const argument = (): string => {
    while (tex.charAt(at) === ' ') at++
    if (tex.charAt(at) === '{') {
      at++
      return sequence('}')
    }
    return atom() ?? ''
  }

  /** One thing, read and written; undefined at the end or at a closing brace. */
  const atom = (): string | undefined => {
    const char = tex.charAt(at)
    if (char === '' || char === '}') return undefined
    if (char === '{') {
      at++
      return sequence('}')
    }
    if (char === '^' || char === '_') {
      at++
      const body = argument()
      return char === '^' ? shift(body, RAISED, '^') : shift(body, LOWERED, '_')
    }
    if (char !== '\\') {
      at++
      return char
    }
    const name = command()
    if (ESCAPED.has(name)) return name
    if (name in SPACES) return SPACES[name] as string
    if (name in SYMBOLS) {
      const symbol = SYMBOLS[name] as string
      // A letter written as a command, as \mu, runs on into the letters after it, as `\mu s`
      // reads μs: the space after a command's name only ends the name, as in TeX.
      if (/^[A-Za-z]+$/.test(name) && /^\p{L}$/u.test(symbol)) {
        const after = /^ +(?=[A-Za-z])/.exec(tex.slice(at))?.[0]
        if (after) at += after.length
      }
      return symbol
    }
    if (IGNORED.has(name)) {
      // The space after a command's name only ends the name, as in TeX.
      skipSpaces()
      return ''
    }
    if (AS_WRITTEN.has(name)) return argument()
    if (name in ACCENTS) return `${argument()}${ACCENTS[name]}`
    if (name === 'frac' || name === 'tfrac' || name === 'dfrac') {
      const top = argument()
      return `${part(top)}/${part(argument())}`
    }
    if (name === 'sqrt') return `√${part(argument())}`
    const physics = physicsText(name)
    if (physics !== undefined) return physics
    return name
  }

  /**
   * A further argument in braces, if one follows, as physics reads it: past any spaces, except
   * for `\braket`'s second argument, which must follow at once and not be empty (RND-003).
   */
  const optional = (atOnce = false): string | undefined => {
    if (atOnce)
      return tex.charAt(at) === '{' && !/^\{ *\}/.test(tex.slice(at)) ? argument() : undefined
    const spaces = /^ */.exec(tex.slice(at))?.[0].length ?? 0
    if (tex.charAt(at + spaces) !== '{') return undefined
    at += spaces
    return argument()
  }

  /** Whether the group in braces at `at` has a `|` outside any inner braces, as `{a|b}` does. */
  const barInGroup = (): boolean => {
    let from = at
    while (tex.charAt(from) === ' ') from++
    if (tex.charAt(from) !== '{') return false
    let depth = 0
    for (let i = from; i < tex.length; i++) {
      const char = tex.charAt(i)
      if (char === '\\') i++
      else if (char === '{') depth++
      else if (char === '}' && --depth === 0) return false
      else if (char === '|' && depth === 1) return true
    }
    return false
  }

  /** The spaces after a command's name, which only end the name, as in TeX. */
  const skipSpaces = () => {
    while (tex.charAt(at) === ' ') at++
  }

  /**
   * The physics package's commands as text (RND-003), read as the drawing reads them: kets, bras
   * and their products, expectation values and matrix elements, (anti)commutators, absolute
   * values and norms, vectors, operators, and derivatives as a fraction. Undefined for any other
   * command.
   */
  const physicsText = (name: string): string | undefined => {
    if (!PHYSICS_TEXT.has(name)) return undefined
    // A star mostly changes how large the brackets are drawn.
    const starred = tex.charAt(at) === '*'
    if (starred) at++
    const words = PHYSICS_WORDS[name]
    if (words !== undefined) {
      skipSpaces()
      return words
    }
    switch (name) {
      case 'ket':
        return `|${argument()}⟩`
      case 'bra': {
        const bra = argument()
        // A bra then a ket joins into one product, as the drawing joins them.
        const ket = /^ *\\ket(?![A-Za-z])\*?/.exec(tex.slice(at))
        if (!ket) return `⟨${bra}|`
        at += ket[0].length
        return `⟨${bra}|${argument()}⟩`
      }
      case 'abs':
      case 'absolutevalue':
      case 'vqty':
        return `|${argument()}|`
      case 'norm':
        return `‖${argument()}‖`
      case 'pqty':
        return `(${argument()})`
      case 'bqty':
        return `[${argument()}]`
      case 'Bqty':
        return `{${argument()}}`
      case 'qty':
      case 'quantity':
        // Its brackets are the ones written after it.
        return ''
      case 'vb':
      case 'vectorbold':
        return argument()
      case 'va':
      case 'vectorarrow':
        return `${argument()}⃗`
      case 'vu':
      case 'vectorunit':
        return `${argument()}̂`
      case 'dd':
      case 'differential': {
        skipSpaces()
        return `d${optional() ?? ''}`
      }
      case 'braket':
      case 'innerproduct':
      case 'ip': {
        // One argument with its bar reads as the braket package's (RND-003).
        if (name === 'braket' && barInGroup()) return `⟨${argument()}⟩`
        const left = argument()
        const right = optional(name === 'braket') ?? (starred ? left : undefined)
        return right === undefined ? `⟨${left}⟩` : `⟨${left}|${right}⟩`
      }
      case 'expval':
      case 'ev':
      case 'expectationvalue': {
        const operator = argument()
        const state = optional()
        return state === undefined ? `⟨${operator}⟩` : `⟨${state}|${operator}|${state}⟩`
      }
      case 'mel':
      case 'matrixel':
      case 'matrixelement':
        return `⟨${argument()}|${argument()}|${argument()}⟩`
      case 'ketbra':
      case 'op':
      case 'dyad':
      case 'outerproduct': {
        const ket = argument()
        return `|${ket}⟩⟨${optional() ?? ket}|`
      }
      case 'comm':
      case 'commutator':
        return `[${argument()}, ${argument()}]`
      case 'acomm':
      case 'anticommutator':
      case 'pb':
      case 'poissonbracket':
        return `{${argument()}, ${argument()}}`
      default: {
        const d = name === 'dv' || name === 'derivative' ? 'd' : '∂'
        const top = argument()
        const by = optional()
        return by === undefined ? `${d}/${d}${top}` : `${d}${part(top)}/${d}${by}`
      }
    }
  }

  /** Things up to `end`, or the end of the formula. */
  const sequence = (end?: string): string => {
    let out = ''
    for (;;) {
      if (end && tex.charAt(at) === end) {
        at++
        return out
      }
      const next = atom()
      if (next === undefined) {
        if (tex.charAt(at) === '}') at++
        if (at >= tex.length || end) return out
        continue
      }
      out += next
    }
  }

  // Marks composed with their letters where Unicode has the pair, as â.
  return sequence().replace(/ {2,}/g, ' ').trim().normalize('NFC')
}
