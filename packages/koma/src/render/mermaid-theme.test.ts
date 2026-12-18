// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest'

const library = vi.hoisted(() => ({
  initialize: vi.fn(),
  render: vi.fn(async () => ({
    svg: '<svg xmlns="http://www.w3.org/2000/svg"><text>A</text></svg>',
  })),
}))
vi.mock('mermaid', () => ({ default: library }))

afterEach(() => {
  document.head.querySelectorAll('style').forEach((node) => {
    node.remove()
  })
  document.body.replaceChildren()
})

it('DGM-004 UI-004: Mermaid uses resolved slide styles when authored rules override legacy tokens', async () => {
  const sheet = document.createElement('style')
  sheet.textContent = `
    body { color: #ff0000; background: #101010; font-family: AppFont; }
    .slide { --koma-color: #000000; --koma-background: #000000;
      --koma-code-background: #000000;
      color: #17212d; background-color: #ffffff; font-family: SlideFont; }
    .slide pre { background-color: #f6f8fa; }
  `
  document.head.append(sheet)
  const { drawMermaid } = await import('./diagram/mermaid')
  await drawMermaid('flowchart LR\nA --> B', 'theme-test')
  expect(library.initialize).toHaveBeenCalledWith(
    expect.objectContaining({
      securityLevel: 'strict',
      htmlLabels: false,
      look: 'classic',
      themeVariables: expect.objectContaining({
        background: 'rgb(255, 255, 255)',
        fontFamily: 'SlideFont',
        primaryColor: 'rgb(246, 248, 250)',
        primaryTextColor: 'rgb(23, 33, 45)',
        primaryBorderColor: 'rgb(23, 33, 45)',
        lineColor: 'rgb(23, 33, 45)',
        textColor: 'rgb(23, 33, 45)',
        nodeBorder: 'rgb(23, 33, 45)',
        useGradient: false,
        clusterBkg: 'rgb(255, 255, 255)',
        clusterBorder: 'rgb(23, 33, 45)',
        edgeLabelBackground: 'rgb(255, 255, 255)',
      }),
    }),
  )
  expect(document.querySelector('.slide')).toBeNull()
})
