import { escapeHtml } from '../../render/html'
import { LASER, laserCss } from '../../render/laser'
import { pageTurnCss } from '../../render/motion/page-motion'
import { PLAYER_JS } from './player-script'

export interface ShareMeta {
  imageUrl?: string | undefined
  url?: string | undefined
  description?: string | undefined
  noindex?: boolean | undefined
}

export interface HtmlPlayerOptions {
  width: number
  height: number
  interactiveSteps: boolean
  viewerControls: boolean
}

/** Open Graph and crawler metadata tags injected for shared standalone HTML links (SHR-001). */
export function buildShareMetaTags(title: string, shareMeta: ShareMeta): string[] {
  const tags: string[] = []
  if (shareMeta.noindex !== false) {
    tags.push('<meta name="robots" content="noindex, nofollow">')
  }
  tags.push(`<meta property="og:title" content="${escapeHtml(title)}">`)
  tags.push('<meta property="og:type" content="website">')
  if (shareMeta.description) {
    tags.push(`<meta property="og:description" content="${escapeHtml(shareMeta.description)}">`)
  }
  if (shareMeta.imageUrl) {
    tags.push(`<meta property="og:image" content="${escapeHtml(shareMeta.imageUrl)}">`)
  }
  if (shareMeta.url) {
    tags.push(`<meta property="og:url" content="${escapeHtml(shareMeta.url)}">`)
  }
  tags.push('<meta name="twitter:card" content="summary_large_image">')
  return tags
}

/** CSS for the standalone HTML player, step visibility, viewer controls, laser, and page turns. */
export function buildHtmlPlayerCss(): string {
  return `${PLAYER_CSS}\n${pageTurnCss}`
}

/**
 * Early inline `<head>` script that computes `--fit` synchronously before `<body>` parses, so
 * slide 1 renders at the exact fitted scale on first paint even while large decks stream
 * (EXP-004, SHR-001).
 */
export function buildHtmlFitScript(width: number, height: number): string {
  return `(()=>{const f=()=>{const w=innerWidth||document.documentElement.clientWidth,h=innerHeight||document.documentElement.clientHeight;if(w>0&&h>0)document.documentElement.style.setProperty('--fit',String(Math.min(w/${width},h/${height})))};f();addEventListener('resize',f)})()`
}

/** Inline player script for standalone HTML exports (EXP-004, SHR-001). */
export function buildHtmlPlayerScript(options: HtmlPlayerOptions): string {
  return PLAYER_JS.replace('PAGE_WIDTH', String(options.width))
    .replace('PAGE_HEIGHT', String(options.height))
    .replace('LASER_SHARE', String(LASER.share))
    .replace('LASER_LEAST', String(LASER.least))
    .replace('INTERACTIVE_STEPS', options.interactiveSteps ? 'true' : 'false')
    .replace('VIEWER_CONTROLS', options.viewerControls ? 'true' : 'false')
}

const PLAYER_CSS = `
html, body { margin: 0; height: 100%; overflow: hidden; background: #000; }
.player {
  position: fixed;
  inset: 0;
  -webkit-tap-highlight-color: transparent;
  touch-action: manipulation;
}
.player > .slide {
  position: absolute;
  left: 50%;
  top: 50%;
  transform: translate(-50%, -50%) scale(var(--fit, 1));
}
.player > .slide[hidden] { display: none; }
.player .slide .step-hidden { visibility: hidden; }
.deck-name {
  position: absolute;
  width: 1px;
  height: 1px;
  margin: -1px;
  overflow: hidden;
  clip-path: inset(50%);
  white-space: nowrap;
}
.player.laser-on { cursor: none; }
.embed-controls {
  position: fixed;
  right: 12px;
  bottom: 12px;
  z-index: 20;
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 4px 8px;
  border-radius: 999px;
  background: rgba(15, 23, 42, 0.72);
  color: #f8fafc;
  font: 13px/1 system-ui, -apple-system, sans-serif;
  backdrop-filter: blur(6px);
  -webkit-tap-highlight-color: transparent;
  touch-action: manipulation;
  transition: opacity 0.25s ease;
}
.embed-controls button {
  appearance: none;
  border: 0;
  background: transparent;
  color: inherit;
  cursor: pointer;
  padding: 4px 6px;
  border-radius: 999px;
  font: inherit;
  line-height: 1;
  -webkit-tap-highlight-color: transparent;
  touch-action: manipulation;
}
.embed-controls button:hover,
.embed-controls button:focus-visible {
  background: rgba(255, 255, 255, 0.18);
  outline: none;
}
.embed-controls button[aria-disabled="true"] {
  opacity: 0.45;
  cursor: not-allowed;
}
.embed-controls .embed-count {
  font-variant-numeric: tabular-nums;
  padding: 0 2px;
  white-space: nowrap;
}
@media (hover: hover) and (pointer: fine) {
  .embed-controls.is-idle { opacity: 0; }
  .embed-controls:hover,
  .embed-controls:focus-within { opacity: 1; }
}
@media (pointer: coarse) {
  .embed-controls button {
    min-width: 36px;
    min-height: 36px;
    display: inline-flex;
    align-items: center;
    justify-content: center;
  }
}
${laserCss('.laser-dot')}
`
