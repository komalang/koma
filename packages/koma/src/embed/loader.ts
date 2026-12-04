/**
 * The one script a page with try-it embeds carries (EMB-001). It defines nothing itself: it loads
 * the embeds once one is on screen, or at once when the reader touches one first. Until then the
 * page is what was built: the source as text and the pictures `koma export` drew.
 */
export const EMBED_TAGS = ['koma-playground', 'koma-editor', 'koma-preview'] as const

let loading: Promise<unknown> | undefined

/** Load and define the embeds, once. */
export const define = () => {
  loading ??= import('./define')
  return loading
}

/** Watch the page's embeds and define them when one is seen or touched. */
export function watch(doc: Document = document): void {
  const embeds = [...doc.querySelectorAll(EMBED_TAGS.join(','))]
  if (!embeds.length) return
  const touched = () => void define()
  for (const embed of embeds)
    for (const type of ['pointerdown', 'focusin', 'keydown'])
      embed.addEventListener(type, touched, { once: true, capture: true })
  if (!('IntersectionObserver' in window)) return void define()
  const seen = new IntersectionObserver((entries) => {
    if (!entries.some((entry) => entry.isIntersecting)) return
    seen.disconnect()
    void define()
  })
  for (const embed of embeds) seen.observe(embed)
}

watch()
