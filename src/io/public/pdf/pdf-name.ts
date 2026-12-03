/** Canonical derivative names bind the exact original bytes and one-based selected page. */
export async function pdfDerivedName(bytes: Uint8Array, page: number): Promise<string> {
  if (!Number.isSafeInteger(page) || page < 1) throw Error('Invalid PDF page')
  const hash = await crypto.subtle.digest('SHA-256', new Uint8Array(bytes))
  const key = [...new Uint8Array(hash)].map((n) => n.toString(16).padStart(2, '0')).join('')
  return `pdf-${key}-page-${page}.svg`
}
