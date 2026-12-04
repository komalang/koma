import { createRequire } from 'node:module'
import { inject, vi } from 'vitest'
import { registerMigrations } from '../../packages/koma/src/core/lang/format/migration-notes'
import { loaded } from './time-limit'

// Every reader in the tests says the notes on old forms, as the command line does (LANG-040).
registerMigrations()

declare module 'vitest' {
  export interface ProvidedContext {
    /** A stage's own quiet budget for a test, in ms (vite.config.ts). */
    testTimeout?: number
  }
}

// The default limits (5 s a test, or the stage's own budget, and 10 s a hook) stretched by the
// load when each file starts.
vi.setConfig({ testTimeout: loaded(inject('testTimeout') ?? 5000), hookTimeout: loaded(10_000) })

// jsdom's cascade (`getComputedStyle`) reads style rules at the top of a sheet and in `@media`,
// never in an `@layer` block, so the theme's rules, drawn in the theme layer (THM-021), would
// vanish from every computed style in a jsdom test. Here a layer block is read as a `@media`
// block that always applies: its rules take part by specificity and order. jsdom has no order of
// layers; which side wins across the layer is tested in a real browser (theme-layer.spec.ts).
if (typeof window !== 'undefined' && 'CSSLayerBlockRule' in window) {
  const require = createRequire(import.meta.url)
  const media = require('jsdom/lib/generated/idl/CSSMediaRule.js') as {
    isImpl: (value: unknown) => boolean
  }
  const layer = require('jsdom/lib/generated/idl/CSSLayerBlockRule.js') as {
    isImpl: (value: unknown) => boolean
  }
  const impl = require('jsdom/lib/jsdom/living/css/CSSLayerBlockRule-impl.js') as {
    implementation: { prototype: object }
  }
  const isMedia = media.isImpl
  if (!(media as { layered?: boolean }).layered) {
    media.isImpl = (value) => isMedia(value) || layer.isImpl(value)
    ;(media as { layered?: boolean }).layered = true
    if (!('media' in impl.implementation.prototype))
      Object.defineProperty(impl.implementation.prototype, 'media', { get: () => ({ _list: [] }) })
  }
}
