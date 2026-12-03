/** Decode an actual UTF-8 source; never turn ZIP bytes into replacement characters. */
export function decodeSource(bytes: Uint8Array): string {
  if (
    bytes[0] === 0x50 &&
    bytes[1] === 0x4b &&
    ((bytes[2] === 0x03 && bytes[3] === 0x04) ||
      (bytes[2] === 0x05 && bytes[3] === 0x06) ||
      (bytes[2] === 0x07 && bytes[3] === 0x08))
  )
    throw Error('ZIP archives are not Koma text sources')
  return new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes)
}
