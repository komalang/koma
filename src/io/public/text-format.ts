/**
 * How a deck file is written, kept from opening to saving (FMT-001): its line
 * ending and whether it starts with a UTF-8 byte order mark. The deck text in
 * between is always LF with no BOM.
 */
import { detectLineEnding, fromLF, type LineEnding, toLF } from './line-endings'

export interface TextFormat {
  ending: LineEnding
  bom: boolean
}

const BOM = '﻿'

/** The deck text of a file read with its BOM kept, and how the file was written. */
export function readText(raw: string): { text: string; format: TextFormat } {
  const bom = raw.startsWith(BOM)
  const body = bom ? raw.slice(BOM.length) : raw
  return { text: toLF(body), format: { ending: detectLineEnding(body), bom } }
}

/** The deck text as the file had it written. */
export function writeText(text: string, format: TextFormat): string {
  return (format.bom ? BOM : '') + fromLF(text, format.ending)
}
