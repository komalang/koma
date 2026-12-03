/** The folder name a theme copy is written under: letters, digits and dashes only. */
export function themeCopyName(name: string): string {
  const cleaned = name
    .normalize('NFKC')
    .toLowerCase()
    .replace(/\.koma$/, '')
    .replace(/[^\p{L}\p{N}]+/gu, '-')
    .replace(/^-+|-+$/g, '')
  return [...(cleaned || 'theme')].slice(0, 40).join('')
}
