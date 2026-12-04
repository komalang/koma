/**
 * A small XML reader for the parts of office archives (IO-015). It reads elements, attributes,
 * text, CDATA and namespaces, and nothing that could make a small file large or reach outside it:
 * any document type declaration (`<!DOCTYPE`, and so `<!ENTITY`) refuses the part, and the only
 * entity references are the five XML predefines and numeric character references. It needs no
 * DOM, so `koma import` reads the same way on Node as Open does in the browser.
 */
import { ImportError } from './ir'

interface XmlAttribute {
  /** The local name, without its prefix. */
  readonly name: string
  /** The namespace URI; '' for an attribute without a prefix. */
  readonly ns: string
  readonly value: string
}

export interface XmlElement {
  /** The local name, without its prefix. */
  readonly name: string
  /** The namespace URI; '' when none is in scope. */
  readonly ns: string
  readonly attributes: readonly XmlAttribute[]
  readonly children: readonly XmlNode[]
}

export type XmlNode = XmlElement | string

/** How deep elements may nest; the readers walk trees recursively. */
export const XML_DEPTH_LIMIT = 256

const XML_NS = 'http://www.w3.org/XML/1998/namespace'
const PREDEFINED: Readonly<Record<string, string>> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
}

interface Building {
  readonly name: string
  readonly ns: string
  readonly qname: string
  readonly attributes: XmlAttribute[]
  readonly children: XmlNode[]
  readonly scope: ReadonlyMap<string, string>
}

const isNamespaceDeclaration = (name: string) => name === 'xmlns' || name.startsWith('xmlns:')

function resolve(qname: string, scope: ReadonlyMap<string, string>, attribute: boolean) {
  const colon = qname.indexOf(':')
  if (colon < 0) return { name: qname, ns: attribute ? '' : (scope.get('') ?? '') }
  return { name: qname.slice(colon + 1), ns: scope.get(qname.slice(0, colon)) ?? '' }
}

/** A numeric character reference's code point, or undefined for a named entity. */
function characterCode(name: string): number | undefined {
  if (/^#x[0-9a-f]+$/i.test(name)) return Number.parseInt(name.slice(2), 16)
  if (/^#[0-9]+$/.test(name)) return Number.parseInt(name.slice(1), 10)
  return undefined
}

class XmlReader {
  readonly #text: string
  readonly #part: string
  readonly #stack: Building[] = []
  #root: XmlElement | undefined
  #at = 0

  constructor(text: string, part: string) {
    this.#text = text
    this.#part = part
    if (text.charCodeAt(0) === 0xfeff) this.#at = 1
  }

  fail(message: string): never {
    throw new ImportError('unreadable', `${this.#part} is not well-formed XML: ${message}`)
  }

  unsafe(message: string): never {
    throw new ImportError('unsafe-archive', `${this.#part} ${message}`)
  }

  decode(raw: string): string {
    if (!raw.includes('&')) return raw
    return raw.replace(/&([^;&\s]*);?/g, (match, name: string) => {
      if (!match.endsWith(';')) return this.fail('a bare & is not escaped')
      const predefined = PREDEFINED[name]
      if (predefined !== undefined) return predefined
      const code = characterCode(name)
      if (code === undefined)
        return this.unsafe(`refers to the entity &${name};, which import does not expand`)
      if (code === 0 || code > 0x10ffff || (code >= 0xd800 && code <= 0xdfff))
        return this.fail(`&${name}; is not a character`)
      return String.fromCodePoint(code)
    })
  }

  read(): XmlElement {
    const text = this.#text
    while (this.#at < text.length) {
      const open = text.indexOf('<', this.#at)
      this.#characters(open < 0 ? text.length : open)
      if (open < 0) break
      this.#at = this.#markup(open)
    }
    const open = this.#stack.at(-1)
    if (open) this.fail(`<${open.qname}> is not closed`)
    return this.#root ?? this.fail('there is no root element')
  }

  #characters(end: number) {
    if (end <= this.#at) return
    const raw = this.#text.slice(this.#at, end)
    const parent = this.#stack.at(-1)
    if (parent) parent.children.push(this.decode(raw))
    else if (raw.trim()) this.fail('text stands outside the root element')
  }

  #closing(open: number, mark: string, what: string) {
    const close = this.#text.indexOf(mark, open)
    if (close < 0) this.fail(`${what} is not closed`)
    return close
  }

  /** Reads the markup at `open`, returning where reading goes on. */
  #markup(open: number): number {
    const text = this.#text
    if (text.startsWith('<?', open))
      return this.#closing(open + 2, '?>', 'a processing instruction') + 2
    if (text.startsWith('<!--', open)) return this.#closing(open + 4, '-->', 'a comment') + 3
    if (text.startsWith('<![CDATA[', open)) {
      const close = this.#closing(open + 9, ']]>', 'a CDATA section')
      const parent = this.#stack.at(-1) ?? this.fail('a CDATA section stands outside an element')
      parent.children.push(text.slice(open + 9, close))
      return close + 3
    }
    // A document type declaration is where entity expansion and external entities live.
    if (text.startsWith('<!', open))
      this.unsafe('declares a document type (<!DOCTYPE or <!ENTITY), which import refuses')
    if (text.startsWith('</', open)) return this.#endTag(open)
    return this.#startTag(open)
  }

  #attach(element: Building) {
    const done: XmlElement = {
      name: element.name,
      ns: element.ns,
      attributes: element.attributes,
      children: element.children,
    }
    const parent = this.#stack.at(-1)
    if (parent) parent.children.push(done)
    else this.#root = done
  }

  #endTag(open: number): number {
    const close = this.#closing(open + 2, '>', 'an end tag')
    const qname = this.#text.slice(open + 2, close).trim()
    const element = this.#stack.pop()
    if (!element || element.qname !== qname) this.fail(`</${qname}> does not close an open element`)
    this.#attach(element)
    return close + 1
  }

  /** The attributes of a start tag, from `cursor` to its `>` or `/>`. */
  #attributes(qname: string, from: number) {
    const text = this.#text
    const raw: [string, string][] = []
    let cursor = from
    for (;;) {
      while (cursor < text.length && /\s/.test(text.charAt(cursor))) cursor++
      if (text.startsWith('>', cursor)) return { raw, end: cursor + 1, selfClosing: false }
      if (text.startsWith('/>', cursor)) return { raw, end: cursor + 2, selfClosing: true }
      const attribute = /^([^\s=/>]+)\s*=\s*(["'])/.exec(text.slice(cursor, cursor + 512))
      const [match, name, quote] = attribute ?? []
      if (!match || !name || !quote) return this.fail(`<${qname}> has a malformed attribute`)
      const valueStart = cursor + match.length
      const valueEnd = this.#closing(valueStart, quote, `An attribute of <${qname}>`)
      const value = text.slice(valueStart, valueEnd)
      if (value.includes('<')) this.fail(`<${qname}> has a < in an attribute`)
      raw.push([name, this.decode(value)])
      cursor = valueEnd + 1
    }
  }

  #startTag(open: number): number {
    if (this.#root) this.fail('a second root element follows the first')
    const qname = /^[^\s/>]+/.exec(this.#text.slice(open + 1, open + 513))?.[0]
    if (!qname) return this.fail('a start tag has no name')
    const { raw, end, selfClosing } = this.#attributes(qname, open + 1 + qname.length)
    const inherited = this.#stack.at(-1)?.scope ?? new Map([['xml', XML_NS]])
    const declared = raw.filter(([name]) => isNamespaceDeclaration(name))
    const scope = declared.length
      ? new Map([...inherited, ...declared.map(([name, value]) => [name.slice(6), value] as const)])
      : inherited
    const seen = new Set<string>()
    const attributes: XmlAttribute[] = []
    for (const [name, value] of raw) {
      if (seen.has(name)) this.fail(`<${qname}> repeats the attribute ${name}`)
      seen.add(name)
      if (!isNamespaceDeclaration(name)) attributes.push({ ...resolve(name, scope, true), value })
    }
    const element: Building = {
      ...resolve(qname, scope, false),
      qname,
      attributes,
      children: [],
      scope,
    }
    if (selfClosing) this.#attach(element)
    else if (this.#stack.length >= XML_DEPTH_LIMIT)
      this.unsafe(`nests elements deeper than ${XML_DEPTH_LIMIT}`)
    else this.#stack.push(element)
    return end
  }
}

/** Parses one XML part; `part` names it in errors. Throws `ImportError` and nothing else. */
export function parseXml(text: string, part: string): XmlElement {
  return new XmlReader(text, part).read()
}

/** A namespace, or the several URIs one vocabulary is written under (transitional and strict). */
export type Namespace = string | readonly string[]

const inNamespace = (element: XmlElement, ns: Namespace) =>
  typeof ns === 'string' ? element.ns === ns : ns.includes(element.ns)

export const isElement = (node: XmlNode | undefined): node is XmlElement => typeof node === 'object'

/** Whether `node` is the element `name` in `ns`. */
export const is = (node: XmlNode | undefined, ns: Namespace, name: string): node is XmlElement =>
  isElement(node) && node.name === name && inNamespace(node, ns)

/** The child elements, optionally only those named `name` in `ns`. */
export function elements(parent: XmlElement | undefined, ns?: Namespace, name?: string) {
  const found: XmlElement[] = []
  for (const node of parent?.children ?? [])
    if (isElement(node) && (ns === undefined || (inNamespace(node, ns) && node.name === name)))
      found.push(node)
  return found
}

export const child = (parent: XmlElement | undefined, ns: Namespace, name: string) =>
  parent?.children.find((node): node is XmlElement => is(node, ns, name))

/** The first element along a path of child names, all in `ns`. */
export function path(parent: XmlElement | undefined, ns: Namespace, ...names: string[]) {
  let found = parent
  for (const name of names) found = child(found, ns, name)
  return found
}

/** Every descendant named `name` in `ns`, in document order. */
export function descendants(parent: XmlElement | undefined, ns: Namespace, name: string) {
  const found: XmlElement[] = []
  const visit = (element: XmlElement) => {
    for (const node of element.children)
      if (isElement(node)) {
        if (is(node, ns, name)) found.push(node)
        visit(node)
      }
  }
  if (parent) visit(parent)
  return found
}

/** An attribute's value by local name, in `ns` ('' for one without a prefix). */
export function attr(element: XmlElement | undefined, name: string, ns: Namespace = '') {
  return element?.attributes.find(
    (attribute) =>
      attribute.name === name &&
      (typeof ns === 'string' ? attribute.ns === ns : ns.includes(attribute.ns)),
  )?.value
}

/** The element's text, every descendant's text in order. */
export function textContent(element: XmlElement | undefined): string {
  if (!element) return ''
  return element.children.map((node) => (isElement(node) ? textContent(node) : node)).join('')
}
