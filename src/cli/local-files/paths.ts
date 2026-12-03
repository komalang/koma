import { createHash } from 'node:crypto'

/** Only presentation resources, never arbitrary files beside the selected document. */
export const resourceType = (path: string): string | undefined => {
  const extension = path.split('.').pop()?.toLowerCase() ?? ''
  return (
    {
      pdf: 'application/pdf',
      svg: 'image/svg+xml',
      png: 'image/png',
      jpg: 'image/jpeg',
      jpeg: 'image/jpeg',
      gif: 'image/gif',
      webp: 'image/webp',
      avif: 'image/avif',
      woff: 'font/woff',
      woff2: 'font/woff2',
      ttf: 'font/ttf',
      otf: 'font/otf',
      css: 'text/css',
      json: 'application/json',
    } as Record<string, string>
  )[extension]
}
export const hash = (bytes: Uint8Array) => createHash('sha256').update(bytes).digest('hex')
export const parts = (path: string) => {
  const names = path.split('/')
  if (
    names.some(
      (name) =>
        !name ||
        name.startsWith('.') ||
        name === 'node_modules' ||
        /[\\:]/.test(name) ||
        [...name].some((char) => char.charCodeAt(0) < 32),
    )
  )
    throw new Error('Path is not available')
  return names
}
