import type { SpeechPart } from '../../../core/notes/speech-plan'

export const MAX_WAVE_BYTES = 32 * 1024 * 1024

export class InvalidWave extends Error {}
export class WaveLimit extends Error {}

interface Wave {
  format: Buffer
  samples: Buffer
  rate: number
  frame: number
  bits: number
}

function wave(file: Buffer): Wave {
  if (
    file.length < 12 ||
    file.length > MAX_WAVE_BYTES ||
    file.toString('ascii', 0, 4) !== 'RIFF' ||
    file.toString('ascii', 8, 12) !== 'WAVE'
  )
    throw new InvalidWave()
  const end = file.readUInt32LE(4) + 8
  if (end > file.length) throw new InvalidWave()
  let format: Buffer | undefined
  let samples: Buffer | undefined
  for (let start = 12; start + 8 <= end; ) {
    const length = file.readUInt32LE(start + 4)
    const next = start + 8 + length
    if (next > end) throw new InvalidWave()
    const kind = file.toString('ascii', start, start + 4)
    if (kind === 'fmt ') format = file.subarray(start + 8, next)
    else if (kind === 'data') samples = file.subarray(start + 8, next)
    start = next + (length % 2)
  }
  if (!format || !samples || format.length < 16 || !samples.length) throw new InvalidWave()
  const kind = format.readUInt16LE(0)
  const channels = format.readUInt16LE(2)
  const rate = format.readUInt32LE(4)
  const frame = format.readUInt16LE(12)
  const bits = format.readUInt16LE(14)
  if (
    !((kind === 1 && [8, 16, 24, 32].includes(bits)) || (kind === 3 && [32, 64].includes(bits))) ||
    !channels ||
    !rate ||
    frame !== (channels * bits) / 8 ||
    rate * frame !== format.readUInt32LE(8) ||
    samples.length % frame !== 0
  )
    throw new InvalidWave()
  return { format, samples, rate, frame, bits }
}

export function wavSeconds(data: Buffer): number {
  const { samples, rate, frame } = wave(data)
  return samples.length / (rate * frame)
}

/** Concatenate the provider samples of each part, and its pause, at standard speed. */
export async function speechWave(
  parts: readonly SpeechPart[],
  synth: (text: string) => Promise<Buffer>,
  signal?: AbortSignal,
) {
  signal?.throwIfAborted()
  if (parts.length === 1 && parts[0]) {
    const output = await synth(parts[0].text)
    signal?.throwIfAborted()
    wavSeconds(output)
    return output
  }
  let first: Wave | undefined
  let bytes = 0
  const chunks: Buffer[] = []
  for (const [index, part] of parts.entries()) {
    signal?.throwIfAborted()
    const segment = wave(await synth(part.text))
    first ??= segment
    if (!segment.format.subarray(0, 16).equals(first.format.subarray(0, 16)))
      throw new InvalidWave()
    const pause = index + 1 < parts.length ? (part.pause ?? 0) : 0
    const length = segment.samples.length + Math.round(pause * first.rate) * first.frame
    if (bytes + length + 64 > MAX_WAVE_BYTES) throw new WaveLimit()
    bytes += length
    // Silence is the middle of the range, which eight-bit samples write as 0x80.
    const silence = Buffer.alloc(length - segment.samples.length, first.bits === 8 ? 0x80 : 0)
    chunks.push(segment.samples, silence)
  }
  signal?.throwIfAborted()
  if (!first || !bytes) return undefined
  const padding = bytes % 2
  const fmt = first.format.subarray(0, 16)
  const header = Buffer.alloc(44)
  header.write('RIFF', 0)
  header.writeUInt32LE(36 + bytes + padding, 4)
  header.write('WAVEfmt ', 8)
  header.writeUInt32LE(fmt.length, 16)
  fmt.copy(header, 20)
  header.write('data', 36)
  header.writeUInt32LE(bytes, 40)
  return Buffer.concat([header, ...chunks, Buffer.alloc(padding)])
}
