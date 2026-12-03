/**
 * The formulas a curve is drawn from (LANG-031): a small expression language of its own, read and
 * evaluated here without `eval` or a library. Numbers (`2`, `0.5`, `1e-3`), `t`, `pi`, `e`, the
 * operators `+ - * / ^` with unary minus and parentheses, the built-in functions below, and the
 * functions a deck or its theme defines under `functions:`.
 *
 * `^` binds tighter than unary minus and groups from the right, as in mathematics: `-2^2` is −4
 * and `2^3^2` is 2^9.
 */

/** A formula read into a tree. */
export type Expr =
  | { k: 'num'; v: number }
  | { k: 'var'; name: string }
  | { k: 'neg'; a: Expr }
  | { k: 'bin'; op: '+' | '-' | '*' | '/' | '^'; a: Expr; b: Expr }
  | { k: 'call'; name: string; args: Expr[] }

/** Why a formula cannot be read or used, in a few English words, for a finding's detail. */
export type FormulaProblem =
  | { kind: 'syntax'; message: string }
  | { kind: 'unknown'; name: string }
  | { kind: 'arity'; name: string }
  | { kind: 'recursive'; name: string }

/** A problem as a finding's detail says it. */
export function problemText(problem: FormulaProblem): string {
  switch (problem.kind) {
    case 'syntax':
      return problem.message
    case 'unknown':
      return `unknown name ${problem.name}`
    case 'arity':
      return `wrong number of arguments to ${problem.name}`
    case 'recursive':
      return `${problem.name} calls itself`
  }
}

/** The number the constants stand for. */
const CONSTANTS: Readonly<Record<string, number>> = { pi: Math.PI, e: Math.E }

/** The variable a curve's formula runs over, from 0 at the box's left to 1 at its right. */
const LEGACY_CURVE_VARIABLE = 't'

/**
 * The complementary error function, by the Chebyshev fit of Numerical Recipes (`erfcc`), whose
 * fractional error is below 1.2e-7 everywhere.
 */
function erfc(x: number): number {
  const z = Math.abs(x)
  const t = 1 / (1 + 0.5 * z)
  const r =
    t *
    Math.exp(
      -z * z -
        1.26551223 +
        t *
          (1.00002368 +
            t *
              (0.37409196 +
                t *
                  (0.09678418 +
                    t *
                      (-0.18628806 +
                        t *
                          (0.27886807 +
                            t *
                              (-1.13520398 +
                                t * (1.48851587 + t * (-0.82215223 + t * 0.17087277)))))))),
    )
  return x >= 0 ? r : 2 - r
}

/** Lanczos' coefficients for g = 7, n = 9, accurate to about 1e-15. */
const LANCZOS = [
  0.99999999999980993, 676.5203681218851, -1259.1392167224028, 771.32342877765313,
  -176.61502916214059, 12.507343278686905, -0.13857109526572012, 9.9843695780195716e-6,
  1.5056327351493116e-7,
]

/** The gamma function, by Lanczos' approximation, with the reflection formula below ½. */
function gamma(x: number): number {
  if (Number.isInteger(x) && x <= 0) return Number.NaN
  if (x < 0.5) return Math.PI / (Math.sin(Math.PI * x) * gamma(1 - x))
  const z = x - 1
  let sum = LANCZOS[0] as number
  for (let i = 1; i < LANCZOS.length; i++) sum += (LANCZOS[i] as number) / (z + i)
  const t = z + 7.5
  return Math.sqrt(2 * Math.PI) * t ** (z + 0.5) * Math.exp(-t) * sum
}

type Fn = (...args: number[]) => number

/**
 * The built-in functions, each with how many arguments it takes (`min` and `max` take two or
 * more). `log` is the natural logarithm; `sinc(x)` is sin(x)/x, 1 at 0; `step(x)` is Heaviside's,
 * 1 from 0 on; `mod(a, b)` has the sign of `b`; `round` takes halves up.
 */
const BUILTINS: Readonly<Record<string, { arity: number | 'many'; fn: Fn }>> = {
  sin: { arity: 1, fn: Math.sin },
  cos: { arity: 1, fn: Math.cos },
  tan: { arity: 1, fn: Math.tan },
  asin: { arity: 1, fn: Math.asin },
  acos: { arity: 1, fn: Math.acos },
  atan: { arity: 1, fn: Math.atan },
  atan2: { arity: 2, fn: Math.atan2 },
  sinh: { arity: 1, fn: Math.sinh },
  cosh: { arity: 1, fn: Math.cosh },
  tanh: { arity: 1, fn: Math.tanh },
  exp: { arity: 1, fn: Math.exp },
  log: { arity: 1, fn: Math.log },
  log10: { arity: 1, fn: Math.log10 },
  sqrt: { arity: 1, fn: Math.sqrt },
  abs: { arity: 1, fn: Math.abs },
  sign: { arity: 1, fn: Math.sign },
  floor: { arity: 1, fn: Math.floor },
  ceil: { arity: 1, fn: Math.ceil },
  round: { arity: 1, fn: Math.round },
  min: { arity: 'many', fn: Math.min },
  max: { arity: 'many', fn: Math.max },
  mod: { arity: 2, fn: (a, b) => a - b * Math.floor(a / b) },
  erf: { arity: 1, fn: (x) => 1 - erfc(x) },
  erfc: { arity: 1, fn: erfc },
  sinc: { arity: 1, fn: (x) => (x === 0 ? 1 : Math.sin(x) / x) },
  gamma: { arity: 1, fn: gamma },
  step: { arity: 1, fn: (x) => (Number.isNaN(x) ? Number.NaN : x >= 0 ? 1 : 0) },
}

const takes = (arity: number | 'many', count: number) =>
  arity === 'many' ? count >= 2 : arity === count

/** A name: a letter, then letters, digits and `_`. */
const NAME = /^[A-Za-z][A-Za-z0-9_]*$/

type Token =
  | { t: 'num'; v: number; at: number }
  | { t: 'name'; v: string; at: number }
  | { t: 'op'; v: string; at: number }

function tokenize(source: string): Token[] | FormulaProblem {
  const tokens: Token[] = []
  let i = 0
  while (i < source.length) {
    const c = source[i] as string
    if (/\s/.test(c)) {
      i++
      continue
    }
    const number = /^(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?/.exec(source.slice(i))
    if (number) {
      tokens.push({ t: 'num', v: Number(number[0]), at: i })
      i += number[0].length
      continue
    }
    const name = /^[A-Za-z][A-Za-z0-9_]*/.exec(source.slice(i))
    if (name) {
      tokens.push({ t: 'name', v: name[0], at: i })
      i += name[0].length
      continue
    }
    if ('+-*/^(),'.includes(c)) {
      tokens.push({ t: 'op', v: c, at: i })
      i++
      continue
    }
    return { kind: 'syntax', message: `unexpected ${c}` }
  }
  return tokens
}

/** A formula read into its tree, or why it cannot be. */
export function parseFormula(source: string): { expr: Expr } | { problem: FormulaProblem } {
  const tokens = tokenize(source)
  if (!Array.isArray(tokens)) return { problem: tokens }
  let at = 0
  const peek = () => tokens[at]
  const isOp = (v: string) => {
    const token = peek()
    return token?.t === 'op' && token.v === v
  }
  class Stop extends Error {}
  const fail = (message: string): never => {
    throw new Stop(message)
  }
  const expect = (v: string) => {
    if (!isOp(v)) fail(peek() ? `expected ${v}` : `missing ${v}`)
    at++
  }
  // sum := product (('+' | '-') product)*
  const sum = (): Expr => {
    let left = product()
    while (isOp('+') || isOp('-')) {
      const op = (tokens[at++] as Token).v as '+' | '-'
      left = { k: 'bin', op, a: left, b: product() }
    }
    return left
  }
  // product := unary (('*' | '/') unary)*
  const product = (): Expr => {
    let left = unary()
    while (isOp('*') || isOp('/')) {
      const op = (tokens[at++] as Token).v as '*' | '/'
      left = { k: 'bin', op, a: left, b: unary() }
    }
    return left
  }
  // unary := ('-' | '+') unary | power
  const unary = (): Expr => {
    if (isOp('-')) {
      at++
      return { k: 'neg', a: unary() }
    }
    if (isOp('+')) {
      at++
      return unary()
    }
    return power()
  }
  // power := atom ('^' unary)?, so `^` groups from the right and takes a signed exponent.
  const power = (): Expr => {
    const base = atom()
    if (!isOp('^')) return base
    at++
    return { k: 'bin', op: '^', a: base, b: unary() }
  }
  const atom = (): Expr => {
    const token = peek()
    if (!token) return fail('missing a value')
    if (token.t === 'num') {
      at++
      return { k: 'num', v: token.v }
    }
    if (token.t === 'name') {
      at++
      if (!isOp('(')) return { k: 'var', name: token.v }
      at++
      const args: Expr[] = []
      if (!isOp(')')) {
        args.push(sum())
        while (isOp(',')) {
          at++
          args.push(sum())
        }
      }
      expect(')')
      return { k: 'call', name: token.v, args }
    }
    if (token.v === '(') {
      at++
      const inner = sum()
      expect(')')
      return inner
    }
    return fail(`unexpected ${token.v}`)
  }
  try {
    if (!tokens.length) return { problem: { kind: 'syntax', message: 'empty' } }
    const expr = sum()
    const rest = peek()
    if (rest) return { problem: { kind: 'syntax', message: `unexpected ${rest.v}` } }
    return { expr }
  } catch (error) {
    if (error instanceof Stop) return { problem: { kind: 'syntax', message: error.message } }
    throw error
  }
}

/** A function a deck or theme defines (LANG-031): `name(p, q): body`. */
export interface FunctionDefinition {
  name: string
  params: string[]
  body: Expr
  /** As written, to carry to where the curve is drawn. */
  source: string
}

/** The definitions by name. */
export type Definitions = Readonly<Record<string, FunctionDefinition>>

/** The written definitions by their head (`rc(t)`), as `functions:` holds them. */
export type WrittenFunctions = Readonly<Record<string, string>>

const HEAD = /^\s*([A-Za-z][A-Za-z0-9_]*)\s*\(\s*([^()]*?)\s*\)\s*$/

/**
 * Definitions read from `functions:` (LANG-031): each head `name(p, …)` with one or more
 * parameters, each body a formula. A definition that cannot be read, that names a built-in or a
 * constant, that uses a name it does not know, or that calls itself, directly or through
 * another, is reported by its head and left out; the others stay.
 */
export function readDefinitions(written: WrittenFunctions): {
  definitions: Record<string, FunctionDefinition>
  problems: { head: string; problem: FormulaProblem }[]
} {
  const read: Record<string, FunctionDefinition> = Object.create(null)
  const problems: { head: string; problem: FormulaProblem }[] = []
  const heads: Record<string, string> = Object.create(null)
  for (const [head, source] of Object.entries(written)) {
    const match = HEAD.exec(head)
    const name = match?.[1]
    const params = match?.[2]?.split(',').map((p) => p.trim()) ?? []
    if (!match || !name || !params.length || params.some((p) => !NAME.test(p))) {
      problems.push({ head, problem: { kind: 'syntax', message: `cannot read ${head}` } })
      continue
    }
    if (
      Object.hasOwn(BUILTINS, name) ||
      Object.hasOwn(CONSTANTS, name) ||
      params.some((p) => Object.hasOwn(CONSTANTS, p)) ||
      new Set(params).size !== params.length ||
      Object.hasOwn(read, name)
    ) {
      problems.push({ head, problem: { kind: 'syntax', message: `cannot define ${head}` } })
      continue
    }
    const parsed = parseFormula(source)
    if ('problem' in parsed) {
      problems.push({ head, problem: parsed.problem })
      continue
    }
    read[name] = { name, params, body: parsed.expr, source }
    heads[name] = head
  }
  // A definition that calls one left out is left out too, until none is.
  const bad = new Set<string>()
  const callsOf = (expr: Expr, out: Set<string>) => {
    if (expr.k === 'call') {
      if (!Object.hasOwn(BUILTINS, expr.name)) out.add(expr.name)
      for (const arg of expr.args) callsOf(arg, out)
    } else if (expr.k === 'neg') callsOf(expr.a, out)
    else if (expr.k === 'bin') {
      callsOf(expr.a, out)
      callsOf(expr.b, out)
    }
    return out
  }
  // Recursion: a definition that reaches itself by following what it calls.
  const calls = new Map(
    Object.entries(read).map(([name, definition]) => [name, callsOf(definition.body, new Set())]),
  )
  const reaches = (from: string, target: string) => {
    const seen = new Set<string>()
    const stack = [...(calls.get(from) ?? [])]
    while (stack.length) {
      const next = stack.pop() as string
      if (next === target) return true
      if (seen.has(next)) continue
      seen.add(next)
      stack.push(...(calls.get(next) ?? []))
    }
    return false
  }
  for (const name of Object.keys(read))
    if (reaches(name, name)) {
      bad.add(name)
      problems.push({ head: heads[name] as string, problem: { kind: 'recursive', name } })
    }
  for (const name of bad) delete read[name]
  // What is left must use only names it knows.
  let changed = true
  while (changed) {
    changed = false
    for (const [name, definition] of Object.entries(read)) {
      const problem = checkExpr(definition.body, read, new Set(definition.params))
      if (!problem) continue
      problems.push({ head: heads[name] as string, problem })
      delete read[name]
      changed = true
    }
  }
  return { definitions: read, problems }
}

/** The first name `expr` uses that is not known, or a call with the wrong arguments. */
function checkExpr(
  expr: Expr,
  definitions: Definitions,
  variables: ReadonlySet<string>,
): FormulaProblem | undefined {
  switch (expr.k) {
    case 'num':
      return undefined
    case 'var':
      return variables.has(expr.name) || Object.hasOwn(CONSTANTS, expr.name)
        ? undefined
        : { kind: 'unknown', name: expr.name }
    case 'neg':
      return checkExpr(expr.a, definitions, variables)
    case 'bin':
      return checkExpr(expr.a, definitions, variables) ?? checkExpr(expr.b, definitions, variables)
    case 'call': {
      const builtin = Object.hasOwn(BUILTINS, expr.name) ? BUILTINS[expr.name] : undefined
      const own = Object.hasOwn(definitions, expr.name) ? definitions[expr.name] : undefined
      if (!builtin && !own) return { kind: 'unknown', name: expr.name }
      const count = expr.args.length
      if (builtin ? !takes(builtin.arity, count) : own?.params.length !== count)
        return { kind: 'arity', name: expr.name }
      for (const arg of expr.args) {
        const problem = checkExpr(arg, definitions, variables)
        if (problem) return problem
      }
      return undefined
    }
  }
}

type Compiled = (scope: Float64Array) => number

/**
 * A formula of one input (which may have aliases) as a function, or why it cannot be one: a name it does not know, a call with
 * the wrong arguments. `definitions` should come from `readDefinitions`, which has left out the
 * ones that call themselves.
 */
export function compileFormula(
  source: string,
  definitions: Definitions = {},
  variables: readonly string[] = [LEGACY_CURVE_VARIABLE],
): { fn: (value: number) => number } | { problem: FormulaProblem } {
  const parsed = parseFormula(source)
  if ('problem' in parsed) return parsed
  const problem = checkExpr(parsed.expr, definitions, new Set(variables))
  if (problem) return { problem }
  const compiledDefinitions = new Map<string, Compiled>()
  const compile = (expr: Expr, slots: ReadonlyMap<string, number>): Compiled => {
    switch (expr.k) {
      case 'num': {
        const v = expr.v
        return () => v
      }
      case 'var': {
        const slot = slots.get(expr.name)
        if (slot !== undefined) return (scope) => scope[slot] as number
        const v = CONSTANTS[expr.name] as number
        return () => v
      }
      case 'neg': {
        const a = compile(expr.a, slots)
        return (scope) => -a(scope)
      }
      case 'bin': {
        const a = compile(expr.a, slots)
        const b = compile(expr.b, slots)
        switch (expr.op) {
          case '+':
            return (scope) => a(scope) + b(scope)
          case '-':
            return (scope) => a(scope) - b(scope)
          case '*':
            return (scope) => a(scope) * b(scope)
          case '/':
            return (scope) => a(scope) / b(scope)
          case '^':
            return (scope) => a(scope) ** b(scope)
        }
        break
      }
      case 'call': {
        const args = expr.args.map((arg) => compile(arg, slots))
        if (Object.hasOwn(BUILTINS, expr.name)) {
          const fn = (BUILTINS[expr.name] as { fn: Fn }).fn
          if (args.length === 1) {
            const [a] = args as [Compiled]
            return (scope) => fn(a(scope))
          }
          return (scope) => fn(...args.map((arg) => arg(scope)))
        }
        const definition = definitions[expr.name] as FunctionDefinition
        const body = compiledDefinition(definition)
        return (scope) => body(Float64Array.from(args, (arg) => arg(scope)))
      }
    }
    return () => Number.NaN
  }
  const compiledDefinition = (definition: FunctionDefinition): Compiled => {
    const known = compiledDefinitions.get(definition.name)
    if (known) return known
    // Filled in once compiled; a definition never reaches itself, so it is not called before.
    let body: Compiled = () => Number.NaN
    const call: Compiled = (scope) => body(scope)
    compiledDefinitions.set(definition.name, call)
    body = compile(definition.body, new Map(definition.params.map((p, i) => [p, i])))
    return call
  }
  const top = compile(parsed.expr, new Map(variables.map((name) => [name, 0])))
  const scope = new Float64Array(1)
  return {
    fn: (value: number) => {
      scope[0] = value
      return top(scope)
    },
  }
}

/** The names of the definitions `source` reaches, directly or through others. */
export function reachedDefinitions(source: string, definitions: Definitions): string[] {
  const parsed = parseFormula(source)
  if ('problem' in parsed) return []
  const reached = new Set<string>()
  const walk = (expr: Expr) => {
    if (expr.k === 'call') {
      if (Object.hasOwn(definitions, expr.name) && !reached.has(expr.name)) {
        reached.add(expr.name)
        walk((definitions[expr.name] as FunctionDefinition).body)
      }
      for (const arg of expr.args) walk(arg)
    } else if (expr.k === 'neg') walk(expr.a)
    else if (expr.k === 'bin') {
      walk(expr.a)
      walk(expr.b)
    }
  }
  walk(parsed.expr)
  return [...reached]
}
