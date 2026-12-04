/** The picture's own size, once it is known: a loaded picture's, or a PDF page's drawing. */
function ownSize(picture: Element): { width: number; height: number } | undefined {
  if (picture instanceof HTMLImageElement)
    return picture.naturalWidth && picture.naturalHeight
      ? { width: picture.naturalWidth, height: picture.naturalHeight }
      : undefined
  const box = (picture as SVGSVGElement).viewBox?.baseVal
  return box?.width && box.height ? { width: box.width, height: box.height } : undefined
}

/**
 * Gives a cropped picture's stand-in the size of the part shown (LANG-004, 7m): the picture's own
 * width and height times the shares left, so the figure sizes it as it sizes the picture.
 */
export function sizeCrop(frame: HTMLElement, size: { width: number; height: number }) {
  const room = frame.parentElement
  const stand = room?.previousElementSibling
  if (!room?.matches('.koma-crop-room') || !(stand instanceof HTMLCanvasElement)) return
  const share = (name: string) => Number(frame.style.getPropertyValue(name)) || 0
  const across = Math.round(size.width * (1 - share('--crop-left') - share('--crop-right')))
  const down = Math.round(size.height * (1 - share('--crop-top') - share('--crop-bottom')))
  if (!(across > 0 && down > 0)) return
  if (stand.width !== across) stand.width = across
  if (stand.height !== down) stand.height = down
  room.style.setProperty('--crop-across-size', String(across))
  room.style.setProperty('--crop-down-size', String(down))
}

/** The pictures of cropped figures under `root`, each with its frame. */
function croppedPictures(root: ParentNode) {
  return [...root.querySelectorAll<HTMLElement>('.koma-crop')].flatMap((frame) => {
    const picture = frame.querySelector(':scope > img, :scope > .pdf-figure > svg')
    return picture ? [{ frame, picture }] : []
  })
}

/**
 * Sizes every cropped picture's stand-in under `root` as soon as the picture's own size is known
 * (LANG-004, 7m). Until then it keeps the proportions the shares alone give.
 */
export function sizeCrops(root: ParentNode) {
  for (const { frame, picture } of croppedPictures(root)) {
    const size = () => {
      const own = ownSize(picture)
      if (own) sizeCrop(frame, own)
    }
    if (!(picture instanceof HTMLImageElement) || picture.complete) size()
    else picture.addEventListener('load', size, { once: true })
  }
}

/**
 * Sizes the stand-ins of a copy that is not drawn, as a file written out (EXP-002): each picture
 * is loaded on its own to learn its size.
 */
export async function sizeCropsLoaded(root: ParentNode) {
  await Promise.all(
    croppedPictures(root).map(async ({ frame, picture }) => {
      if (!(picture instanceof HTMLImageElement)) {
        const own = ownSize(picture)
        if (own) sizeCrop(frame, own)
        return
      }
      const src = picture.getAttribute('src')
      if (!src) return
      const probe = new Image()
      probe.src = src
      await probe.decode().catch(() => undefined)
      if (probe.naturalWidth && probe.naturalHeight)
        sizeCrop(frame, { width: probe.naturalWidth, height: probe.naturalHeight })
    }),
  )
}
