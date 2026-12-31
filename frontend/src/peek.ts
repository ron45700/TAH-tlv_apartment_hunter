// The numbers and rules of the long press on a closed card (DECISIONS #579). Pure; the listeners are
// `components/Peek.tsx`'s.

/** How long a still finger waits before the peek opens. */
export const HOLD_MS = 420
/** A finger that moved further than this before it opened is scrolling or swiping. */
export const STILL_PX = 10
/** The peek's text moves this many times the finger's movement. */
export const SCROLL_RATE = 1.35
/** The card gives a little once the press looks like a hold. */
export const GIVE_MS = 120

export function isStill(dx: number, dy: number): boolean {
  return Math.hypot(dx, dy) <= STILL_PX
}

/** Where the text stands for a finger that went from `fromY` to `toY`: with the finger, as a page, and
 *  never past its ends, so a finger that turns round moves it at once. Kept by the caller, not read back
 *  from the browser, which rounds it. */
export function scrolled(at: number, fromY: number, toY: number, end: number): number {
  return Math.max(0, Math.min(end, at + (fromY - toY) * SCROLL_RATE))
}
