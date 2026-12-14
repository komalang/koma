/** Fixed fictional inputs shared by correctness checks and non-gating measurements. */
export function highlightDocument(pages = 200): string {
  const page = (p: number) => `---
layout: content
---
[title: Results ${p} with $E = mc^2$]\nText with **strong** words and \`code\`.\n; a note\n[box #m${p} .note x=60 y=70 w=30: Check the *numbers*]\n[col1 grow=3\n- point\n]\n\`\`\`python\nprint("[box x=1: a]")\n\`\`\`\n`
  return `===\ntitle: Large\n===\n\n${Array.from({ length: pages }, (_, p) => page(p)).join('\n+++\n')}`
}

export function tokenDocument(pages: number): string {
  const out = ['===', 'title: Large', 'size: 16:9', '===', '']
  for (let p = 0; p < pages; p++) {
    if (p) out.push('+++')
    out.push(
      '---',
      'layout: content',
      `id: p${p}`,
      '---',
      `[label: Part ${p}]`,
      `[title: Results ${p} with $E = mc^2$]`,
      'Plain text with **strong** words, `code` and $x_i$.',
      '; a note to oneself',
      `[box #memo${p} .note x=60 y=70 w=30 h=20: Check the *numbers*]`,
      '[col weight=3:',
      '- first point',
      '- second point',
      ']',
      '```python',
      'print("[box x=1: not a koma]")',
      '```',
      '$$',
      '\\int_0^1 f(x)\\,dx',
      '$$',
      '"""\nSay why it matters.\n"""',
      '',
    )
  }
  return out.join('\n')
}
