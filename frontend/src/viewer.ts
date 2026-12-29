// The photo viewer's pure logic (DECISIONS #542): which photo a scroll offset shows, which photos
// load, what a key does, and how the viewer's one history entry is entered and left. No DOM is read
// here but `history` and `window` in the two history functions, which are only called from events.

/** The photo a scroll track shows: its offset (negative in a right-to-left track) over its width. */
export function indexFromScroll(scrollLeft: number, width: number, total: number): number {
  if (width <= 0 || total <= 0) return 0
  return Math.max(0, Math.min(total - 1, Math.round(Math.abs(scrollLeft) / width)))
}

/** The offset that shows photo `index` in a track `width` wide. */
export function scrollOffset(index: number, width: number, rtl: boolean): number {
  return index * width * (rtl ? -1 : 1)
}

/** Only the photo shown and its two neighbours load. */
export function shouldLoad(photo: number, current: number): boolean {
  return Math.abs(photo - current) <= 1
}

/** The photo `direction` away (1 is the next one), kept inside the set. */
export function clampIndex(index: number, direction: number, total: number): number {
  return Math.max(0, Math.min(total - 1, index + direction))
}

/** What an arrow key does: the next photo lies to the left in a right-to-left page. */
export function keyStep(key: string, rtl: boolean): 1 | -1 | 0 {
  if (key === 'ArrowLeft') return rtl ? 1 : -1
  if (key === 'ArrowRight') return rtl ? -1 : 1
  return 0
}

/** Keys that would scroll the page behind the viewer (a button keeps its Space). */
export function scrollsPage(key: string, onButton: boolean): boolean {
  if (key === ' ') return !onButton
  return ['PageUp', 'PageDown', 'Home', 'End', 'ArrowUp', 'ArrowDown'].includes(key)
}

/** The next control a Tab reaches inside a set of `count` controls (-1: none); it wraps round. */
export function tabTarget(current: number, count: number, backwards: boolean): number {
  if (count <= 0) return -1
  if (current < 0) return backwards ? count - 1 : 0
  return (current + (backwards ? -1 : 1) + count) % count
}

// --- zoom on a touch screen (DECISIONS.md #546): a pinch enlarges the photo itself from 1x to 4x, a
// double tap toggles 1x and 2.5x at the tapped point, one finger moves an enlarged photo within its
// edges. The math is here; the touches are `components/usePinchZoom.ts`.

export const MIN_ZOOM = 1
export const MAX_ZOOM = 4
export const TAP_ZOOM = 2.5
/** Under this a released pinch goes back to 1x. */
export const SNAP_BELOW = 1.08
export const DOUBLE_TAP_MS = 350
export const DOUBLE_TAP_PX = 40
/** A touch that moved less than this is a tap. */
export const TAP_SLOP_PX = 10

export interface Point {
  x: number
  y: number
}

export function clampZoom(scale: number): number {
  return Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, scale))
}

/** The offsets an enlarged photo may have on one axis: its edges never come inside the screen's.
 * `center` is where the photo's centre lies at offset 0 (it need not be the screen's: the photo is
 * centred between a top bar and a bottom edge); `size` is its own size at 1x. A photo still smaller
 * than the screen on that axis stays where it is. */
export function panRange(center: number, size: number, scale: number, view: number): { min: number; max: number } {
  const half = (size * scale) / 2
  if (half * 2 <= view) return { min: 0, max: 0 }
  return { min: view - center - half, max: half - center }
}

export interface PanRange {
  x: { min: number; max: number }
  y: { min: number; max: number }
}

export function clampPan(offset: Point, range: PanRange): Point {
  const within = (value: number, axis: { min: number; max: number }) => Math.max(axis.min, Math.min(axis.max, value)) + 0 // + 0: never -0
  return { x: within(offset.x, range.x), y: within(offset.y, range.y) }
}

export function distance(a: Point, b: Point): number {
  return Math.hypot(a.x - b.x, a.y - b.y)
}

export function midpoint(a: Point, b: Point): Point {
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }
}

/** The photo's offset after the scale changed from `from` to `to` with the point under `anchor`
 * following `now`: the photo scales about its own centre `center` (where it lies at offset 0). */
export function zoomAbout(anchor: Point, now: Point, center: Point, offset: Point, from: number, to: number): Point {
  const local = { x: (anchor.x - center.x - offset.x) / from, y: (anchor.y - center.y - offset.y) / from }
  return { x: now.x - center.x - to * local.x, y: now.y - center.y - to * local.y }
}

/** Whether a tap at `now` (ms) and `at` is the second of a double tap that began at `first`. */
export function isDoubleTap(first: { at: Point; time: number } | null, at: Point, now: number): boolean {
  return first !== null && now - first.time <= DOUBLE_TAP_MS && distance(first.at, at) <= DOUBLE_TAP_PX
}

/** A double tap's target: back to 1x when enlarged, else 2.5x at the tapped point. */
export function doubleTapScale(scale: number): number {
  return scale > MIN_ZOOM + 0.01 ? MIN_ZOOM : TAP_ZOOM
}

// --- the viewer's history entry -------------------------------------------------------------------
// Opening pushes one entry (same address), so the phone's Back closes the viewer and stays on the
// list. Closing by the X, Escape or a click on the dark goes back through that entry, so none is left
// behind. `route.ts` is not involved: it ignores a push to the current path, and its popstate only
// re-reads a route that did not change.

interface Entry {
  owner: object
  onPop: () => void
}
let active: Entry | null = null

/** Opens the viewer's entry; `onPop` runs when the browser leaves it (Back). One viewer at a time. */
export function enterViewer(owner: object, onPop: () => void): void {
  if (active) return
  history.pushState({ tlvViewer: true }, '')
  active = { owner, onPop }
}

/** Closes the entry `owner` opened, if it is still open; false when it was already left. */
export function leaveViewer(owner: object): boolean {
  if (!active || active.owner !== owner) return false
  active = null
  history.back()
  return true
}

/** Whether a viewer's entry is open (a test, and the card's guard). */
export function viewerOpen(): boolean {
  return active !== null
}

if (typeof window !== 'undefined') {
  window.addEventListener('popstate', () => {
    if (!active) return
    const entry = active
    active = null
    entry.onPop()
  })
}
