/**
 * A small JSON Schema (draft 2020-12) validator for the schemas `@komalang/koma` ships
 * (CLI-021). It knows only the keywords those schemas use and refuses any other, so a schema
 * cannot silently use a keyword the tests do not check. Not a test file itself: vitest is not
 * imported, so the layer rules hold.
 */

export type Schema = boolean | { readonly [keyword: string]: unknown }

/** Keywords that only describe; they never fail an instance. */
const ANNOTATIONS = new Set(['$schema', '$id', '$defs', 'title', 'description', 'deprecated'])
const ASSERTIONS = new Set([
  '$ref',
  'type',
  'const',
  'enum',
  'properties',
  'required',
  'additionalProperties',
  'propertyNames',
  'pattern',
  'minimum',
  'items',
  'oneOf',
  'not',
])

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

function typeOf(value: unknown): string {
  if (value === null) return 'null'
  if (Array.isArray(value)) return 'array'
  if (typeof value === 'number') return Number.isInteger(value) ? 'integer' : 'number'
  return typeof value
}

const matchesType = (value: unknown, type: string) =>
  typeOf(value) === type || (type === 'number' && typeOf(value) === 'integer')

const equal = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)

/** Every keyword of the schema and its subschemas that the validator does not know. */
export function unknownKeywords(schema: Schema, at = '#'): string[] {
  if (typeof schema === 'boolean') return []
  const unknown: string[] = []
  for (const [keyword, value] of Object.entries(schema)) {
    if (!ANNOTATIONS.has(keyword) && !ASSERTIONS.has(keyword)) unknown.push(`${at}/${keyword}`)
    if (['properties', '$defs'].includes(keyword) && isObject(value))
      for (const [name, sub] of Object.entries(value))
        unknown.push(...unknownKeywords(sub as Schema, `${at}/${keyword}/${name}`))
    if (['additionalProperties', 'propertyNames', 'items', 'not'].includes(keyword))
      unknown.push(...unknownKeywords(value as Schema, `${at}/${keyword}`))
    if (keyword === 'oneOf' && Array.isArray(value))
      for (const [i, sub] of value.entries())
        unknown.push(...unknownKeywords(sub as Schema, `${at}/oneOf/${i}`))
  }
  return unknown
}

/** The problems of `value` against `schema`, each with its JSON pointer; empty when valid. */
export function validate(root: Schema, value: unknown): string[] {
  const resolve = (ref: string): Schema => {
    const name = ref.match(/^#\/\$defs\/([\w-]+)$/)?.[1]
    const defs = isObject(root) && isObject(root.$defs) ? root.$defs : {}
    const target = name ? defs[name] : undefined
    if (target === undefined) throw Error(`Unresolvable $ref ${ref}`)
    return target as Schema
  }

  const check = (schema: Schema, instance: unknown, at: string): string[] => {
    if (schema === true) return []
    if (schema === false) return [`${at}: is not allowed`]
    const problems: string[] = []
    const s = schema
    if (typeof s.$ref === 'string') problems.push(...check(resolve(s.$ref), instance, at))
    if (s.type !== undefined) {
      const types = Array.isArray(s.type) ? s.type : [s.type]
      if (!types.some((type) => matchesType(instance, String(type))))
        problems.push(`${at}: is ${typeOf(instance)}, not ${types.join(' or ')}`)
    }
    if ('const' in s && !equal(s.const, instance))
      problems.push(`${at}: is not ${JSON.stringify(s.const)}`)
    if (Array.isArray(s.enum) && !s.enum.some((option) => equal(option, instance)))
      problems.push(`${at}: ${JSON.stringify(instance)} is not one of ${JSON.stringify(s.enum)}`)
    if (typeof instance === 'string' && typeof s.pattern === 'string')
      if (!new RegExp(s.pattern, 'u').test(instance))
        problems.push(`${at}: does not match ${s.pattern}`)
    if (typeof instance === 'number' && typeof s.minimum === 'number' && instance < s.minimum)
      problems.push(`${at}: is below ${s.minimum}`)
    if (Array.isArray(instance) && s.items !== undefined)
      for (const [i, item] of instance.entries())
        problems.push(...check(s.items as Schema, item, `${at}/${i}`))
    if (isObject(instance)) {
      const properties = isObject(s.properties) ? s.properties : {}
      for (const name of Array.isArray(s.required) ? s.required : [])
        if (!(name in instance)) problems.push(`${at}: lacks ${name}`)
      for (const [name, item] of Object.entries(instance)) {
        if (s.propertyNames !== undefined)
          problems.push(...check(s.propertyNames as Schema, name, `${at}/${name} (name)`))
        if (Object.hasOwn(properties, name))
          problems.push(...check(properties[name] as Schema, item, `${at}/${name}`))
        else if (s.additionalProperties !== undefined)
          problems.push(...check(s.additionalProperties as Schema, item, `${at}/${name}`))
      }
    }
    if (Array.isArray(s.oneOf)) {
      const results = s.oneOf.map((sub) => check(sub as Schema, instance, at))
      const passed = results.filter((result) => result.length === 0).length
      if (passed !== 1) {
        const closest = results.reduce((a, b) => (b.length < a.length ? b : a))
        problems.push(
          passed === 0
            ? `${at}: matches none of oneOf (closest: ${closest.join('; ')})`
            : `${at}: matches ${passed} of oneOf`,
        )
      }
    }
    if (s.not !== undefined && check(s.not as Schema, instance, at).length === 0)
      problems.push(`${at}: matches a schema it must not`)
    return problems
  }

  return check(root, value, '')
}
