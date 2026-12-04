import { expect, it } from 'vitest'
import { parseYamlSettings } from '../parser/yaml-settings'
import { pct, px } from '../tree'
import { themeFrame, themeTags } from './theme-settings'

const page = { width: 1000, height: 500 }

it('validates independently declared tags', () => {
  const source = 'tags:\n  lab-theorem: {extends: box}\n'
  const yaml = parseYamlSettings(source)
  expect(yaml.problems).toEqual([])
  expect(themeTags(yaml.values?.get('tags'))).toEqual({
    tags: { 'lab-theorem': { extends: 'box' } },
    problems: [],
  })
  expect(yaml.source).toBe(source)
})

it('THM-011: a sample frame is read in percent of the page from % or px', () => {
  expect(themeFrame([px(60), pct(20), pct(40), px(300)], page)).toEqual([6, 20, 40, 60])
  expect(themeFrame([{ type: 'number', n: 0 }, pct(0), pct(5), pct(5)], page)).toEqual([0, 0, 5, 5])
})

it('reports invalid definitions rather than inventing geometry or changing standard tags', () => {
  const yaml = parseYamlSettings('tags: {title: {extends: box}, mystery: {extends: missing}}\n')
  expect(themeTags(yaml.values?.get('tags')).problems).toHaveLength(2)
  expect(typeof themeFrame([pct(1), pct(0), pct(0), pct(5)], page)).toBe('string')
  expect(typeof themeFrame([pct(1), pct(0), undefined, pct(5)], page)).toBe('string')
})
