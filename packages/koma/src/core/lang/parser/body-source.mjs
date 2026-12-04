/** Canonical explicit body text for new, owned source; never scans or rewrites a document. */
export function bodySource(content = '', eol = '\n') {
  return `[main:${eol}${content}${content && !content.endsWith(eol) ? eol : ''}]`
}
