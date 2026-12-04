/** Each document's promise for the task that is drawing pages now. */
const drawing = new WeakMap<Document, Promise<void>>()

/**
 * Resolves once the task that is drawing pages has drawn them all: one promise for every page of
 * a document drawn in that task. The pages that wait for it before reading their styles read them
 * one after another, so the document is laid out for them once rather than once a page, as it is
 * when each page reads its styles while the next ones are still being drawn (SRC-004).
 */
export function drawnTogether(doc: Document): Promise<void> {
  let drawn = drawing.get(doc)
  if (!drawn) {
    drawn = new Promise<void>((resolve) =>
      queueMicrotask(() => {
        drawing.delete(doc)
        resolve()
      }),
    )
    drawing.set(doc, drawn)
  }
  return drawn
}

/**
 * Runs `run` once the coming frame is painted: a task posted from a frame callback runs after its
 * paint. Asking whether the fonts are in lays the document out, so a page drawn as a key is typed
 * asks after the frame that shows it, which has laid it out already, rather than in the middle of
 * that key's work (SRC-004). Where nothing paints frames, `run` runs once the task has ended.
 */
export function afterPaint(doc: Document, run: () => void) {
  const view = doc.defaultView
  if (view?.requestAnimationFrame) view.requestAnimationFrame(() => view.setTimeout(run))
  else queueMicrotask(run)
}
