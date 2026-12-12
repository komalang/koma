import { TEXT_FONT_FAMILIES, type TextFontRole } from '../../core/model/text-font-roles'

export type TextFontId = `${TextFontRole}-${400 | 700}` | 'sans-500'

/** A local text face that did not load, and why (THM-015). */
export class TextFontError extends Error {
  constructor(
    readonly font: TextFontId,
    readonly reason?: string,
  ) {
    super(`The local text font could not be loaded: ${font}${reason ? ` (${reason})` : ''}`)
    this.name = 'TextFontError'
  }
}

/** Why a face was not drawn: none matched, one did not load, the set refused, or it never came. */
type TextFontFailure = 'faces=0' | `unloaded:${string}` | 'rejected' | 'timeout'

/** After this long a load is asked about: still loading means slow, not missing (THM-015). */
const FACE_PATIENCE_MS = 15000
/** The longest a face may keep loading before the view says it is missing. */
const FACE_LIMIT_MS = 60000
const nextFontAttempt = (doc: Document) =>
  new Promise<void>((resolve) => {
    const view = doc.defaultView
    if (view?.requestAnimationFrame) view.requestAnimationFrame(() => view.setTimeout(resolve, 0))
    else queueMicrotask(resolve)
  })

/**
 * Loads one face for `sample`. It fails only for a reason: no face matched, a face ended in
 * error, the font set refused, or the faces were still not in after FACE_LIMIT_MS. A busy window
 * (the presenter view drawing a long deck while its display changes) is slow, not missing, so at
 * FACE_PATIENCE_MS it waits on while the document still has fonts loading.
 */
export function loadFace(doc: Document, id: TextFontId, sample: string): Promise<void> {
  const [role, weight] = id.split('-') as [keyof typeof TEXT_FONT_FAMILIES, string]
  return new Promise<void>((resolve, reject) => {
    const started = Date.now()
    let timer: ReturnType<typeof setTimeout> | undefined
    let settled = false
    let retries = 0
    const settle = (reason?: TextFontFailure) => {
      if (settled) return
      if (reason && retries++ === 0 && reason !== 'timeout') {
        clearTimeout(timer)
        void nextFontAttempt(doc).then(() => {
          if (settled) return
          tryLoad()
        })
        return
      }
      settled = true
      clearTimeout(timer)
      if (!reason) return resolve()
      // Which face, and why, so a fallback on a host can be traced (THM-015).
      // biome-ignore lint/suspicious/noConsole: a fallback face is traced in the host's web inspector (THM-015)
      console.warn(`Text face ${id} fell back: ${reason}`)
      reject(new TextFontError(id, reason))
    }
    const watch = () => {
      const waited = Date.now() - started
      const loading = doc.fonts.status === 'loading'
      if (loading && waited < FACE_LIMIT_MS)
        timer = setTimeout(watch, Math.min(FACE_PATIENCE_MS, FACE_LIMIT_MS - waited))
      else settle('timeout')
    }
    function tryLoad() {
      timer = setTimeout(watch, FACE_PATIENCE_MS)
      try {
        doc.fonts.load(`${weight} 16px "${TEXT_FONT_FAMILIES[role]}"`, sample).then(
          (faces) => {
            if (!faces.length) return settle('faces=0')
            const unloaded = faces.filter((face) => face.status !== 'loaded')
            if (unloaded.length)
              return settle(
                `unloaded:${[...new Set(unloaded.map((face) => face.status))].join(',')}`,
              )
            settle()
          },
          () => settle('rejected'),
        )
      } catch {
        settle('rejected')
      }
    }
    tryLoad()
  })
}
