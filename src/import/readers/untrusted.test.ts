import { describe, expect, it } from 'vitest'
import { readText } from '../../core/lang/text'
import { emitKoma } from '../emit'
import { bundledImporters } from '../registry'
import { safeLink, TEXT_LIMIT } from './common'

const bytes = (text: string) => new TextEncoder().encode(text)

async function imported(name: string, text: string) {
  const deck = await bundledImporters().read({ name, bytes: bytes(text) })
  const { source, warnings } = emitKoma(deck)
  expect(readText(source).findings.filter((finding) => finding.level === 'error')).toEqual([])
  return { source, warnings: warnings.map((warning) => warning.summary) }
}

const beamer = (body: string) =>
  `\\documentclass{beamer}\n\\begin{document}\n\\begin{frame}{Fictional}\n${body}\n\\end{frame}\n\\end{document}\n`
const reveal = (body: string) =>
  `<div class="reveal"><div class="slides"><section><h2>Fictional</h2>${body}</section></div></div>`
const remark = (markdown: string) =>
  `<textarea id="source">\n# Fictional\n\n${markdown}\n</textarea><script src="remark.js"></script>`

/** What no imported source may hold: a script, a handler, a script or data link, a way out. */
const UNSAFE = /<script|onerror|onclick|javascript:|data:|vbscript:|\.\.\/|\/etc\/passwd|file:/i

describe('IO-020: untrusted input is refused or neutralised', () => {
  it('IO-020: a picture path leaving the folder, absolute, with a scheme or encoded traversal is left out and said', async () => {
    for (const path of [
      '../secret.png',
      'figs/../../secret.png',
      '/etc/passwd',
      'C:/Windows/win.png',
      'figs\\..\\x.png',
      '%2e%2e/x.png',
      'file:///etc/passwd',
      'https://example.org/x.png',
    ]) {
      const tex = await imported('talk.tex', beamer(`\\includegraphics{${path}}`))
      const html = await imported('talk.html', reveal(`<img src="${path}" onerror="alert(1)">`))
      const md = await imported('talk.html', remark(`![x](${path})\n\n<img src="${path}">`))
      for (const { source, warnings } of [tex, html, md]) {
        expect(source).not.toContain('[image')
        expect(source).not.toMatch(UNSAFE)
        expect(warnings.some((summary) => summary.includes('is left out'))).toBe(true)
      }
    }
  })

  it('IO-020: scripts, styles, handlers and script links never reach the source', async () => {
    const html = await imported(
      'talk.html',
      reveal(
        '<p onclick="steal()">Tide <a href="javascript:alert(1)">table</a> <a href="data:text/html,x">data</a></p><script>alert(1)</script><style>p{}</style><img src="data:image/png;base64,AAAA"><iframe src="https://example.org"></iframe>',
      ),
    )
    expect(html.source).toBe('[title: Fictional]\n\n[main: Tide table data]\n')
    expect(html.warnings).toEqual([
      'A javascript: link is left out; its text is kept',
      'The link data:text/html,x is not carried; its text is kept',
      'Scripts and styles are not run or carried',
      'A picture written into the page as data is left out',
      'The <iframe> element is left out',
    ])
    const md = await imported(
      'talk.html',
      remark(
        'Click [here](javascript:alert(1)) or <span onclick="x()">there</span>\n\n<script>\nalert(1)\n</script>',
      ),
    )
    expect(md.source).toBe('[title: Fictional]\n\n[main: Click here or there]\n')
    const tex = await imported('talk.tex', beamer('\\href{javascript:alert(1)}{tide}'))
    expect(tex.source).toContain('[main: tide]')
    for (const { source } of [html, md, tex]) expect(source).not.toMatch(UNSAFE)
  })

  it('IO-020, IO-015: a link is kept only to the web or mail, as one word without a control character', () => {
    expect(safeLink(' https://example.org/kelp ')).toBe('https://example.org/kelp')
    expect(safeLink('mailto:tide@example.org')).toBe('mailto:tide@example.org')
    for (const target of [
      undefined,
      '',
      'javascript:alert(1)',
      'file:///etc/hosts',
      'data:text/html,x',
      'https://example.org/a b',
      'https://example.org/\u0000x',
      'https://example.org/\u0007',
      'mailto:tide@example.org\u007f',
      'https://',
    ])
      expect(safeLink(target), JSON.stringify(target)).toBeUndefined()
  })

  it('IO-020: \\input, \\include, \\write18 and macro definitions are never followed or run', async () => {
    const { source, warnings } = await imported(
      'talk.tex',
      beamer(
        '\\input{/etc/passwd}\n\\include{../chapter}\n\\input ../other.tex\n\\immediate\\write18{rm -rf ~}\n\\def\\x#1{\\input{/etc/shadow}}\\newcommand{\\y}[1]{secret}\nVisible\n\\lstinputlisting{/etc/hosts}',
      ),
    )
    expect(source).toBe('===\nsize: 4:3\n===\n\n[title: Fictional]\n\n[main: Visible]\n')
    expect(warnings).toEqual([
      '\\input is not run or followed',
      '\\include is not run or followed',
      '\\immediate is not run or followed',
      '\\write is not run or followed',
      '\\def is not run or followed',
      '\\newcommand is not run or followed',
      '\\lstinputlisting is not run or followed',
    ])
  })

  it('IO-020: oversized files and nesting past the caps are refused; a broken file is a refusal, not a crash', async () => {
    const read = (name: string, text: string) =>
      bundledImporters().read({ name, bytes: bytes(text) })
    const huge = `\\documentclass{beamer}\n%${'x'.repeat(TEXT_LIMIT)}`
    await expect(read('talk.tex', huge)).rejects.toThrow(/larger than/)
    await expect(read('talk.tex', beamer(`${'{'.repeat(100)}x${'}'.repeat(100)}`))).rejects.toThrow(
      /nests deeper than 64/,
    )
    await expect(
      read('talk.tex', beamer(`${'\\begin{itemize}\\item '.repeat(80)}x`)),
    ).rejects.toMatchObject({ reason: 'unreadable' })
    await expect(read('talk.html', reveal('<div>'.repeat(300)))).rejects.toThrow(
      /nests deeper than 256/,
    )
    await expect(
      read('talk.tex', '\\documentclass{beamer}\n\\begin{document}\\end{document}'),
    ).rejects.toThrow(/no frames/)
    await expect(read('talk.html', '<div class="reveal"></div>')).rejects.toThrow(
      /no Reveal\.js sections/,
    )
  })

  it('IO-020: warnings are capped and counted', async () => {
    const letters = (n: number) => String.fromCharCode(97 + (n % 26), 97 + Math.floor(n / 26))
    const commands = Array.from({ length: 600 }, (_, index) => `\\cmd${letters(index)}`)
    const { warnings } = await imported('talk.tex', beamer(commands.join(' ')))
    expect(warnings).toHaveLength(501)
    expect(warnings.at(-1)).toBe('100 more warning(s)')
  })
})
