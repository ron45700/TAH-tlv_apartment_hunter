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
