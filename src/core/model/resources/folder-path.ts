export function folderPath(url: string): string | undefined {
  const trimmed = url.trim()
  if (!trimmed || /^[a-z][a-z0-9+.-]*:/i.test(trimmed) || /^[/#?]/.test(trimmed)) return undefined
  const parts: string[] = []
  for (const part of trimmed.split(/[?#]/)[0]?.split('/') ?? []) {
    if (part === '' || part === '.') continue
    if (part === '..') {
      if (parts.length === 0) return undefined
      parts.pop()
    } else parts.push(part)
  }
  try {
    return decodeURIComponent(parts.join('/'))
  } catch {
    return parts.join('/')
  }
}
