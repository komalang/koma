import { describe, expect, it } from 'vitest'
import { parseKoma } from '../parser'
import type { Position } from './position'
import {
  type AstDocument,
  type AstElement,
  type AstNode,
  type AstNotes,
  type AstPage,
  type AstSettings,
  type AstToken,
  walkAst,
} from './tree'

type SourceLine = Extract<AstNode, { type: 'sourceLine' }>
type Raw = Extract<AstNode, { type: 'raw' }>

const text = (source: string, at: Position | undefined) =>
  at ? source.slice(at.start.offset, at.end.offset) : undefined

const nodes = <T extends AstNode>(tree: AstDocument, type: T['type']) =>
  [...walkAst(tree)].filter((node): node is T => node.type === type)

const element = (tree: AstDocument, name: string | null) =>
  nodes<AstElement>(tree, 'element').find((node) => node.tagName === name)

describe('KAST-001: each kind of node carries the values the spec lists', () => {
  const source = [
    '===',
    'title: Fictional',
    '===',
    '',
    '[title #top .lead size=2 stray: Hello]',
    '[col:',
    '  Body text',
    ']',
    '"""',
    'Speak slowly.',
    '"""',
    'loose text',
    '',
    '+++',
    '',
    '---',
    'layout: section',
    '---',
    '[box: unfinished',
    '',
  ].join('\n')
  const tree = parseKoma(source)

  it('the root has its children and the fence left open at the end, null when none', () => {
    expect(tree.type).toBe('root')
    expect(tree.data.openFence).toBeNull()
    expect(parseKoma('[code:\n```\nnever closed\n').data.openFence).toBe('```')
  })

  it('pages split the source without a gap; only an explicit page has its +++ boundary', () => {
    const pages = nodes<AstPage>(tree, 'page')
    expect(pages).toHaveLength(2)
    expect(pages[0]?.boundary).toBeUndefined()
    expect(text(source, pages[1]?.boundary)).toBe('+++')
    expect(pages[1]?.position?.start.offset).toBe(pages[0]?.position?.end.offset)
    expect(pages.at(-1)?.position?.end.offset).toBe(source.length)
    // The page's body starts after its boundary and its complete settings.
    expect(text(source, pages[1]?.body)?.trimStart().startsWith('[box: unfinished')).toBe(true)
    // A page includes the newline just before the next page.
    expect(text(source, pages[0]?.position)?.endsWith('loose text\n\n')).toBe(true)
  })

  it('settings know their scope, the body inside the fences, and keep their lines', () => {
    const [deck, page] = nodes<AstSettings>(tree, 'settings')
    expect(deck?.scope).toBe('document')
    expect(text(source, deck?.body)).toContain('title: Fictional')
    expect(page?.scope).toBe('page')
    expect(text(source, page?.body)).toContain('layout: section')
    expect(text(source, page?.body)).not.toContain('---')
    for (const settings of [deck, page]) {
      expect(settings?.children.length).toBeGreaterThan(0)
      expect(settings?.children.every((child) => child.type === 'sourceLine')).toBe(true)
    }
  })

  it('notes keep their body, whether they closed, and their lines; the inside stays content', () => {
    const [notes] = nodes<AstNotes>(tree, 'notes')
    expect(notes?.closed).toBe(true)
    expect(text(source, notes?.body)).toBe('Speak slowly.')
    expect(notes?.children.every((child) => child.type === 'sourceLine')).toBe(true)
    const open = nodes<AstNotes>(parseKoma('[title: A]\n"""\nstill talking\n'), 'notes')[0]
    expect(open?.closed).toBe(false)
    // An element written inside notes is their content, not an element of the page.
    expect(nodes<AstElement>(parseKoma('"""\n[box: inside]\n"""\n'), 'element')).toHaveLength(0)
  })

  it('an element has its name, tag, opening and closing lines with the bracket position', () => {
    const title = element(tree, 'title')
    const col = element(tree, 'col')
    expect(title?.opening).toBeUndefined()
    expect(title?.closing).toBeUndefined()
    expect(text(source, col?.opening)).toBe('[col:')
    expect(text(source, col?.closing?.position)).toBe(']')
    expect(col?.closing?.inline).toBe(false)
    expect(source[col?.closing?.bracket ?? -1]).toBe(']')
    expect(col?.data.line).toBeDefined()
    expect(col?.data.close).toBeDefined()
    const inline = element(parseKoma('[col:\n  Body]\n'), 'col')
    expect(inline?.closing?.inline).toBe(true)
    // An element with no name, only an id, has a null name.
    expect(element(parseKoma('[#top: x]\n'), null)).toBeDefined()
  })

  it('tag tokens keep the kind, the value as written and, for attributes, the = position', () => {
    const tag = element(tree, 'title')?.children.find((child) => child.type === 'elementTag')
    const tokens = (tag?.type === 'elementTag' ? tag.children : []) as AstToken[]
    expect(tokens.map((token) => [token.kind, token.value])).toEqual([
      ['selector', 'title'],
      ['selector', '#top'],
      ['selector', '.lead'],
      ['attributeAssignment', 'size=2'],
      ['bareWord', 'stray'],
    ])
    for (const token of tokens) {
      expect(text(source, token.position)).toBe(token.value)
      expect('children' in token).toBe(false)
    }
    const attribute = tokens.find((token) => token.kind === 'attributeAssignment')
    expect(attribute?.kind === 'attributeAssignment' && attribute.value[attribute.separator]).toBe(
      '=',
    )
  })

  it('source lines keep their kind, text and fence; raw keeps a one-line body as written', () => {
    for (const line of nodes<SourceLine>(tree, 'sourceLine')) {
      expect(line.kind).toBeTypeOf('string')
      expect(text(source, line.position)).toBe(line.value)
    }
    const fenced = nodes<SourceLine>(parseKoma('[main:\n```\ncode\n```\n]\n'), 'sourceLine')
    expect(fenced.filter((line) => line.fence === 'code').map((line) => line.value)).toEqual([
      '```',
      'code',
      '```',
    ])
    const [raw] = nodes<Raw>(tree, 'raw')
    expect(raw?.value).toBe('Hello')
    expect(text(source, raw?.position)).toBe('Hello')
    const col = element(tree, 'col')
    expect(
      col?.children.some((child) => child.type === 'sourceLine' && child.value === '  Body text'),
    ).toBe(true)
  })

  it('bare page text stays a source line of its page; no implicit box node is made', () => {
    const [first] = nodes<AstPage>(tree, 'page')
    expect(
      first?.children.some((child) => child.type === 'sourceLine' && child.value === 'loose text'),
    ).toBe(true)
    expect(nodes<AstElement>(tree, 'element').map((node) => node.tagName)).toEqual(['title', 'col'])
  })

  it('keeps unclosed input as written, with its finding, and the tree survives JSON', () => {
    const unfinished = nodes<SourceLine>(tree, 'sourceLine').find((line) =>
      line.value.startsWith('[box: unfinished'),
    )
    expect(unfinished?.finding).toBe('unclosed-element')
    expect(JSON.parse(JSON.stringify(tree))).toEqual(tree)
  })

  it('a BOM and CRLF are counted as written, in UTF-16 offsets', () => {
    const written = '﻿[title: A]\r\n[box: 😀]\n'
    const parsed = parseKoma(written)
    expect(parsed.position?.start.offset).toBe(0)
    expect(parsed.position?.end.offset).toBe(written.length)
    expect(element(parsed, 'title')?.position?.start.offset).toBe(1)
    const box = element(parsed, 'box')
    expect(text(written, box?.position)).toBe('[box: 😀]')
    expect(box?.position?.start).toMatchObject({ line: 2, column: 1, offset: 13 })
    expect(box?.position?.end.offset).toBe(13 + '[box: 😀]'.length)
  })
})
