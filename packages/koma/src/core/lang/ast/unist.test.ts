import fc from 'fast-check'
import type { Node as UnistNode, Parent as UnistParent } from 'unist'
import { u } from 'unist-builder'
import { removePosition } from 'unist-util-remove-position'
import { visit } from 'unist-util-visit'
import { location } from 'vfile-location'
import { describe, expect, it } from 'vitest'
import { parseKoma } from '../parser'
import { type Position, positionIndex } from './position'
import { type AstDocument, type AstNode, type AstToken, walkAst } from './tree'

const deck = `===
title: Fictional
css: |
  page.dark { color: white; }
===

[title: A shared language]
[col weight=3 #left
  Write **ideas**.
]
"""
Speak slowly.
"""

+++
---
layout: section
---
[title: Next]
loose text
`

describe('KAST-001, KAST-002: the Koma AST is a unist tree', () => {
  it('is walked by unist-util-visit exactly as by walkAst, in source order', () => {
    const tree = parseKoma(deck)
    const ours = [...walkAst(tree)].map((node) => node.type)
    const theirs: string[] = []
    visit(tree as UnistParent, (node) => {
      theirs.push(node.type)
    })
    expect(theirs).toEqual(ours)
    expect(new Set(ours)).toEqual(
      new Set([
        'root',
        'settings',
        'sourceLine',
        'page',
        'element',
        'elementTag',
        'tagToken',
        'raw',
        'notes',
      ]),
    )
  })

  it('every node has a type and a position, parents have node children, literals a value', () => {
    for (const node of walkAst(parseKoma(deck)) as Iterable<UnistNode & Record<string, unknown>>) {
      expect(typeof node.type).toBe('string')
      expect(node.position?.start.offset).toBeTypeOf('number')
      if ('children' in node) {
        expect(Array.isArray(node.children)).toBe(true)
        for (const child of node.children as unknown[]) expect(child).toHaveProperty('type')
      }
      if ('value' in node) expect(node.value).toBeTypeOf('string')
    }
  })

  it('loses only its positions to unist-util-remove-position, and survives JSON', () => {
    const tree = parseKoma(deck)
    const count = [...walkAst(tree)].length
    const copy = structuredClone(tree)
    removePosition(copy as UnistNode, { force: true })
    let nodes = 0
    visit(copy as UnistParent, (node) => {
      nodes++
      expect(node).not.toHaveProperty('position')
    })
    expect(nodes).toBe(count)
    expect(JSON.parse(JSON.stringify(tree))).toEqual(tree)
  })

  it('takes nodes built with unist-builder as its own types', () => {
    const at: Position = {
      start: { line: 1, column: 2, offset: 1 },
      end: { line: 1, column: 7, offset: 6 },
    }
    const token: AstToken = u('tagToken', { kind: 'bareWord' as const, position: at }, 'draft')
    const root: AstDocument = u('root', { position: at, data: { openFence: null } }, [])
    const nodes: AstNode[] = [token, root]
    expect(nodes.map((node) => node.type)).toEqual(['tagToken', 'root'])
  })
})

describe('KAST-002: positions agree with vfile-location', () => {
  const pieces = ['a', 'é', '😀', '\n', '\r\n', '\r', '\t', ' ', '[', ']', '﻿']

  it('gives the same line, column and offset at every offset of any text', () => {
    fc.assert(
      fc.property(fc.array(fc.constantFrom(...pieces), { maxLength: 40 }), (parts) => {
        const source = parts.join('')
        const ours = positionIndex(source)
        const theirs = location(source)
        for (let offset = 0; offset <= source.length; offset++)
          expect(ours.point(offset)).toEqual(theirs.toPoint(offset))
      }),
    )
  })

  it('gives the same answers when it reuses the scanner lines of a parsed deck', () => {
    const tree = parseKoma(deck)
    const theirs = location(deck)
    for (const node of walkAst(tree)) {
      expect(node.position.start).toEqual(theirs.toPoint(node.position.start.offset))
      expect(node.position.end).toEqual(theirs.toPoint(node.position.end.offset))
    }
  })
})
