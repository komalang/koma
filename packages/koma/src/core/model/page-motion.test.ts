import { expect, it } from 'vitest'
import { applyChanges, formatKoma } from '../lang/format'
import { resolveStepMotion } from '../lang/semantics/elements/motion'
import { text } from '../lang/tree'
import { buildDeck } from './deck'

it('LANG-044 LANG-045: pages override document motion, and invalid overrides inherit', () => {
  const source = [
    '===\ntransition: fade\nstep-effect: rise\n===',
    '[title: First]',
    '+++\n\n---\ntransition: push\nstep-effect: appear\n---\n\n[title: Second]',
    '+++\n\n---\ntransition: Fade\nstep-effect: slide\n---\n\n[title: Third]',
  ].join('\n\n')
  const document = buildDeck(source)
  expect(document.slides.map(({ transition, stepEffect }) => [transition, stepEffect])).toEqual([
    ['fade', 'rise'],
    ['push', 'appear'],
    ['fade', 'rise'],
  ])
  expect(
    document.findings.filter(({ code }) => code === 'bad-value').map(({ detail }) => detail),
  ).toEqual(['transition: Fade', 'step-effect: slide'])
})

it('LANG-045: a later child takes the nearest effect, and a shared step enters only on its parent', () => {
  const source = [
    '===\nstep-effect: rise\n===',
    '[box #parent step=1 x=10% y=10% step-effect=fade:',
    '  [box #together step=1 step-effect=appear: One]',
    '  [box #later step=2: Two]',
    ']',
    '[box #unnumbered step-effect=fade x=10% y=50%:',
    '  [box #nested step=3: Three]',
    ']',
    '[box #default step=4 x=50% y=30%: Four]',
    '[box #unused step-effect=rise x=50% y=60%: Always here]',
    '',
  ].join('\n')
  const document = buildDeck(source)
  const slide = document.slides[0]
  if (!slide) throw Error('Missing slide')
  const { steps, entrances } = resolveStepMotion(slide.content.root, slide.stepEffect)
  expect([...steps].map(([element, step]) => [text(element, 'id'), step])).toEqual([
    ['parent', 1],
    ['together', 1],
    ['later', 2],
    ['nested', 3],
    ['default', 4],
  ])
  expect([...entrances].map(([element, effect]) => [text(element, 'id'), effect])).toEqual([
    ['parent', 'fade'],
    ['later', 'fade'],
    ['nested', 'fade'],
    ['default', 'rise'],
  ])
  expect(
    document.findings
      .filter(({ code }) => code === 'step-effect-unused')
      .map(({ detail }) => detail),
  ).toEqual(['shared-step', 'no-step'])
})

it('LANG-044 LANG-045: non-slide documents retain motion but have no active settings', () => {
  const source =
    '===\ntype: article\ntransition: fade\nstep-effect: rise\n===\n\n---\ntransition: push\nstep-effect: appear\n---\n\n[box step=1 step-effect=fade: Text]\n'
  const document = buildDeck(source)
  expect(document.slides[0]?.transition).toBeUndefined()
  expect(document.slides[0]?.stepEffect).toBeUndefined()
  expect(
    document.findings
      .filter(({ code }) => code === 'type-unused-feature')
      .map(({ detail }) => detail),
  ).toEqual(['transition', 'step-effect', 'transition', 'step-effect', 'step', 'step-effect'])
})

it('LANG-045: quoted entrance names survive formatting with the effect next to its step', () => {
  const source = '[box step-effect="rise" x=5% step=2: Text]\n'
  expect(applyChanges(source, formatKoma(source).changes)).toContain('step=2 step-effect=rise')
  const invalid = buildDeck('[box step=2 step-effect=Rise x=5%: Text]\n')
  expect(invalid.findings).toEqual(
    expect.arrayContaining([expect.objectContaining({ code: 'bad-value', detail: 'step-effect' })]),
  )
})
