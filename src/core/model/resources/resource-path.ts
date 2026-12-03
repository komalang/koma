/** One portable relative path, without aliases that change meaning on another filesystem. */
export function assetPath(path: string): string {
  const parts = path.split('/')
  if (
    !path ||
    path.length > 240 ||
    parts.length > 5 ||
    /[\\:#?%<>"|*]/.test(path) ||
    [...path].some((char) => char.charCodeAt(0) < 32 || char.charCodeAt(0) === 127) ||
    parts.some(
      (part) =>
        !part ||
        part === '.' ||
        part === '..' ||
        /[. ]$/.test(part) ||
        /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(part),
    )
  ) {
    throw new Error('Invalid document asset path')
  }
  return path
}
