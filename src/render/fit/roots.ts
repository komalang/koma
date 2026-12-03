/** One page, a part of the document holding pages, or several pages fitted together. */
export type Roots = ParentNode | readonly ParentNode[]

export const rootsOf = (root: Roots): readonly ParentNode[] =>
  Array.isArray(root) ? root : [root as ParentNode]

/** The elements under any of the roots that match `selector`, in order. */
export const within = (root: Roots, selector: string) =>
  rootsOf(root).flatMap((one) => [...one.querySelectorAll<HTMLElement>(selector)])
