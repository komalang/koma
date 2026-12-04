import defaultTheme from '../../themes/default/theme.koma?raw'
import report from '../../themes/report/theme.koma?raw'
import talk from '../../themes/talk/theme.koma?raw'
import { type BuiltInTheme, builtInTheme, SHIPPED_THEMES } from './theme'

/** The authored Koma documents shipped with the application. */
export const OFFICIAL_THEMES: Record<BuiltInTheme, string> = { default: defaultTheme, talk, report }

/** The source of a theme `koma` ships (THM-003), by name; none for any other name. */
export function shippedThemeSource(name: string): string | undefined {
  const theme = builtInTheme(name)
  return theme && SHIPPED_THEMES.includes(theme) ? OFFICIAL_THEMES[theme] : undefined
}
