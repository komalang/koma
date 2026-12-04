import { describe, expect, it } from 'vitest'
import { withThemePalette } from './pptx-palette'

describe('EXP-008: PowerPoint theme colour scheme', () => {
  it('EXP-008: writes primary as accent1, secondary as accent2, chart 3..6 as accent3..6, and 6% tint as lt2', () => {
    const xml =
      '<a:theme><a:themeElements><a:clrScheme name="Office"></a:clrScheme></a:themeElements></a:theme>'
    const rewritten = withThemePalette(xml, {
      name: 'Default',
      colours: [
        '16161D',
        'FFFFFF',
        '5F626F',
        'F2F2F7',
        '2D287F',
        'EDB909',
        '7773AC',
        'F3D25F',
        'ABA9CC',
        'F8E39D',
        '2D287F',
        '2D287F',
      ],
    })
    expect(rewritten).toContain('<a:clrScheme name="Default">')
    expect(rewritten).toContain('<a:dk1><a:srgbClr val="16161D"/></a:dk1>')
    expect(rewritten).toContain('<a:lt1><a:srgbClr val="FFFFFF"/></a:lt1>')
    expect(rewritten).toContain('<a:dk2><a:srgbClr val="5F626F"/></a:dk2>')
    expect(rewritten).toContain('<a:lt2><a:srgbClr val="F2F2F7"/></a:lt2>')
    expect(rewritten).toContain('<a:accent1><a:srgbClr val="2D287F"/></a:accent1>')
    expect(rewritten).toContain('<a:accent2><a:srgbClr val="EDB909"/></a:accent2>')
    expect(rewritten).toContain('<a:accent3><a:srgbClr val="7773AC"/></a:accent3>')
    expect(rewritten).toContain('<a:accent4><a:srgbClr val="F3D25F"/></a:accent4>')
    expect(rewritten).toContain('<a:accent5><a:srgbClr val="ABA9CC"/></a:accent5>')
    expect(rewritten).toContain('<a:accent6><a:srgbClr val="F8E39D"/></a:accent6>')
    expect(rewritten).toContain('<a:hlink><a:srgbClr val="2D287F"/></a:hlink>')
    expect(rewritten).toContain('<a:folHlink><a:srgbClr val="2D287F"/></a:folHlink>')
  })
})
