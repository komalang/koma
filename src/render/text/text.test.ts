// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import { readMarkdownContent } from '../../core/notes/read'
import { renderBlockNode } from './text'

/** What drawing CommonMark finds hard, as a page's notes hold it (PRS-002). */
const edges = `# Edges <b>bold</b> $x$

A [bad](javascript:x) link, [a](https://example.com "T"), ![*a* <i>b</i>](p.png), ![no url],
a missing note[^none], <span>raw $y$</span>, \`\` \`a\` \`\` and a hard\\
break.

- [x] done
  - nested under a task
- item

   - indented

> quote
> on two lines

| a |
| - |
| b |

Caption with ![b](b.png){width=1.50}.

[ref]: https://example.com

<!-- a comment -->
`

describe('drawing the core tree', () => {
  it('RND-002: CommonMark edge cases in notes draw block by block', async () => {
    const html = readMarkdownContent(edges).map((block) =>
      renderBlockNode(block, { text: edges }, ''),
    )
    await expect(`${html.join('\n')}\n`).toMatchFileSnapshot('__golden__/edges.html')
  })
})
