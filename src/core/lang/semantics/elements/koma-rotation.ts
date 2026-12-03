import { isElement, type Node, nodes, text } from '../../tree'

/** Rotation of a container with authored child elements needs transformed child editing/export. */
const hasNestedKoma = (node: Node): boolean =>
  nodes(node).some((child) => isElement(child) || hasNestedKoma(child))

/** Footer content shares a separate group with notes; turning it alone would detach them. */
export const supportsKomaRotation = (node: Node): boolean =>
  text(node, 'name') !== 'line' && text(node, 'name') !== 'footer' && !hasNestedKoma(node)
