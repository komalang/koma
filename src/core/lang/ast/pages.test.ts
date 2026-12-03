import { expect, it } from 'vitest'
import { parseKoma, parseWithDiagnostics } from '../parser'

it('LANG-002 LANG-003 LANG-020 assigns settings and body to explicit pages without moving the document preamble', () => {
  const source =
    '===\ntitle: Sample\n===\n::: \npage { color: black; }\n:::\n+++\n---\nlayout: content\n---\n[main: 😀]\n+++\n\n[title: Next]\n'
  const root = parseKoma(source)
  const pages = root.children.filter((node) => node.type === 'page')
  expect(pages).toHaveLength(2)
  expect(root.children.some((node) => node.type === 'settings' && node.scope === 'document')).toBe(
    true,
  )
  expect(pages[0]?.children.some((node) => node.type === 'settings' && node.scope === 'page')).toBe(
    true,
  )
  expect(source.slice(pages[0]?.body.start.offset, pages[0]?.body.end.offset)).toBe('[main: 😀]\n')
  expect(source.slice(pages[1]?.body.start.offset, pages[1]?.body.end.offset)).toBe(
    '\n[title: Next]\n',
  )
  expect(pages[0]?.position.end.offset).toBe(pages[1]?.position.start.offset)
})

it('LANG-003 LANG-013 gives implicit pages only authored content and no invented delimiter', () => {
  expect(parseKoma('===\ntitle: Sample\n===\n').children.some((node) => node.type === 'page')).toBe(
    false,
  )
  const source = '; preamble\n\n[main: 😀שלום é]\n+++'
  const pages = parseKoma(source).children.filter((node) => node.type === 'page')
  expect(pages).toHaveLength(2)
  expect(pages[0]?.boundary).toBeUndefined()
  expect(pages[0]?.body.start.offset).toBe(source.indexOf('[main'))
  expect(pages[1]?.boundary).toBeDefined()
  expect(pages[1]?.body.start.offset).toBe(source.length)
  expect(pages[1]?.body.end.offset).toBe(source.length)
})

it('LANG-020 keeps quarantined settings in their page up to the next +++ and recovers in the next page', () => {
  const source = '+++\r\n---\r\nlayout: "unfinished\r\n[main: 😀]\r\n+++\r\n\r\n[title: é]\r\n'
  const parsed = parseWithDiagnostics(source)
  const pages = parsed.tree.children.filter((node) => node.type === 'page')
  expect(pages).toHaveLength(2)
  expect(
    pages[0]?.children.some((node) => node.type === 'sourceLine' && node.kind === 'blocked'),
  ).toBe(true)
  expect(
    pages[0]?.children.some((node) => node.type === 'element' && node.tagName === 'main'),
  ).toBe(false)
  expect(
    pages[1]?.children.some((node) => node.type === 'element' && node.tagName === 'title'),
  ).toBe(true)
  expect(parsed.diagnostics[0]?.position.start).toEqual({ line: 2, column: 1, offset: 5 })
  expect(JSON.parse(JSON.stringify(parsed))).toEqual(parsed)
})

it('LANG-003 LANG-013 counts BOM, astral and combining characters in exact CRLF page positions', () => {
  const source = '﻿[main: 😀é]\r\n+++\r\n\r\n[title: שלום]\r\n'
  const pages = parseKoma(source).children.filter((node) => node.type === 'page')
  expect(pages[0]?.position.start).toEqual({ line: 1, column: 1, offset: 0 })
  expect(pages[0]?.position.end).toEqual({ line: 2, column: 1, offset: 15 })
  expect(pages[1]?.position.start).toEqual({ line: 2, column: 1, offset: 15 })
  expect(pages[1]?.body.start).toEqual({ line: 3, column: 1, offset: 20 })
  expect(source.slice(pages[0]?.body.start.offset, pages[0]?.body.end.offset)).toBe(
    '\ufeff[main: 😀é]\r\n',
  )
})
