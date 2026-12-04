import { expect, it } from 'vitest'
import { browserLaunchOptions } from './browser-options'

it('CLI-007: explicit browser paths use the launch API and empty paths preserve defaults', () => {
  expect(browserLaunchOptions('')).toEqual({})
  expect(browserLaunchOptions('/fictional/Chromium Browser')).toEqual({
    executablePath: '/fictional/Chromium Browser',
  })
})

it('CLI-006: deterministic PNG rasterization disables GPU compositing with or without a browser path', () => {
  expect(browserLaunchOptions('', { deterministicRaster: true })).toEqual({
    args: ['--disable-gpu'],
  })
  expect(
    browserLaunchOptions('/fictional/Chromium Browser', { deterministicRaster: true }),
  ).toEqual({
    executablePath: '/fictional/Chromium Browser',
    args: ['--disable-gpu'],
  })
})
