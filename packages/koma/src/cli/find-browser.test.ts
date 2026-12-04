import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { BrowserMissing, browserCandidates, findBrowser } from './find-browser'

describe('CLI-012: the browser koma draws with is one already installed', () => {
  it('looks where Chrome, Chromium and Edge are installed on each system', () => {
    expect(browserCandidates('darwin')[0]).toContain('Google Chrome.app')
    expect(browserCandidates('linux')).toContain('/usr/bin/google-chrome')
    expect(browserCandidates('linux')).toContain('/usr/bin/microsoft-edge')
    const windows = browserCandidates('win32', { PROGRAMFILES: 'C:\\Program Files' })
    expect(windows).toContain(
      join('C:\\Program Files', 'Google', 'Chrome', 'Application', 'chrome.exe'),
    )
    expect(windows).toContain(
      join('C:\\Program Files', 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
    )
  })

  it('takes the named browser first, then the configured one, then the first installed', () => {
    const there = new Set(['/named', '/configured', '/usr/bin/chromium'])
    const exists = (path: string) => there.has(path)
    const env = { KOMA_CHROMIUM_EXECUTABLE_PATH: '/configured' }
    expect(findBrowser(exists, '/named', env, 'linux')).toBe('/named')
    expect(findBrowser(exists, undefined, env, 'linux')).toBe('/configured')
    expect(findBrowser(exists, undefined, {}, 'linux')).toBe('/usr/bin/chromium')
  })

  it('never looks elsewhere when a named or configured browser is not there, and says how to get one', () => {
    const exists = (path: string) => path === '/usr/bin/chromium'
    expect(() => findBrowser(exists, '/missing', {}, 'linux')).toThrow(BrowserMissing)
    expect(() =>
      findBrowser(exists, undefined, { KOMA_CHROMIUM_EXECUTABLE_PATH: '/gone' }, 'linux'),
    ).toThrow(BrowserMissing)
    try {
      findBrowser(() => false, undefined, {}, 'linux')
      throw Error('no browser expected')
    } catch (error) {
      expect(error).toBeInstanceOf(BrowserMissing)
      expect((error as BrowserMissing).code).toBe('no-browser')
      expect((error as Error).message).toContain('--browser')
    }
  })
})
