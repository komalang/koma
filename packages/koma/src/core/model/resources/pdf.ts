/** A PDF figure names one one-based page; source spelling is preserved by callers. */
export function pdfPage(source: string): { path: string; page: number } | undefined {
  const match = /^(.*\.pdf)(?:#page=([1-9]\d*))?$/i.exec(source)
  if (!match?.[1]) return undefined
  const page = Number(match[2] ?? 1)
  if (!Number.isSafeInteger(page)) return undefined
  return { path: match[1], page }
}
