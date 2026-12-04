import { parseDocument } from 'yaml'

/** Candidate Koma text UTI; native OS registration is a separate platform task. */
export const KOMA_TEXT_TYPE = 'com.github.amachino.koma'
const MAX_INFO_BYTES = 65536

function checkInfo(value: unknown): asserts value is Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value))
    throw Error('Unsupported Koma document metadata')
  const info = value as Record<string, unknown>
  if (info.version !== 2 || info.type !== KOMA_TEXT_TYPE)
    throw Error('Unsupported Koma document metadata')
  if (info.transient !== undefined && typeof info.transient !== 'boolean')
    throw Error('Invalid TextBundle transient field')
  for (const key of ['creatorURL', 'creatorIdentifier', 'sourceURL'])
    if (info[key] !== undefined && typeof info[key] !== 'string')
      throw Error('Invalid TextBundle metadata field')
  const own = info[KOMA_TEXT_TYPE]
  if (
    own !== undefined &&
    (!own ||
      typeof own !== 'object' ||
      Array.isArray(own) ||
      (own as Record<string, unknown>).version !== 1)
  )
    throw Error('Unsupported Koma metadata version')
}

/** Validates strict JSON and rejects duplicate keys before preserving third-party metadata. */
export function parseKomaDocInfo(json: string): Record<string, unknown> {
  if (new TextEncoder().encode(json).length > MAX_INFO_BYTES)
    throw Error('Koma document metadata is too large')
  const value: unknown = JSON.parse(json)
  if (parseDocument(json, { schema: 'json', uniqueKeys: true }).errors.length)
    throw Error('Invalid or ambiguous TextBundle metadata')
  checkInfo(value)
  return value
}

/** Produces an owned JSON-compatible copy rather than retaining mutable caller objects. */
export function copyKomaDocInfo(value: unknown): Record<string, unknown> {
  const encoded = JSON.stringify(value)
  if (encoded === undefined) throw Error('Invalid Koma document metadata')
  return parseKomaDocInfo(encoded)
}

export function newKomaDocInfo(): Record<string, unknown> {
  return { version: 2, type: KOMA_TEXT_TYPE, transient: false, [KOMA_TEXT_TYPE]: { version: 1 } }
}
