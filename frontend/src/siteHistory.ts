// The site's own trail in the tab's history (DECISIONS #575, #576). Every entry the site makes holds its
// `index`, how many of the site's entries lie under it, and `from`, the address of the entry just under
// it. So the page knows where the site begins in this tab, and going back never leaves it by mistake.
// Only this module writes to `history` or listens to `popstate`: `route.ts` (the screens) and
// `backEntry.ts` (what lies over the list) both work through it.
//
// `history.go()` ends a moment later, by a `popstate`. The moves the site makes itself run one at a time,
// each to an index and not by a distance, so a press that comes while another move is on its way never
// adds up with it; what must wait for a move to end goes through `whenSettled`.

interface EntryState {
  index: number
  from: string | null
}

/** No `popstate` by then: the move did not happen (a browser forgets the oldest entries). */
const LOST_MS = 1000
/** The user's own Back arrived in the middle of a move: the move has this long to arrive too. */
const STRAY_MS = 150

interface Move {
  target: number
  done?: (arrived: boolean) => void
  timer: ReturnType<typeof setTimeout>
}
let move: Move | null = null
const waiting: (() => void)[] = []
const listeners: ((own: boolean) => void)[] = []

function read(): EntryState | null {
  const kept = (history.state as { tlv?: EntryState } | null)?.tlv
  return kept && Number.isInteger(kept.index) && kept.index >= 0 ? kept : null
}

/** The entry on the screen. One with no index (a fresh load, an address typed) begins a trail of its own:
 *  what lies under it is not counted, so it is never crossed by mistake. */
function here(): EntryState {
  const kept = read()
  if (kept) return kept
  const first: EntryState = { index: 0, from: null }
  history.replaceState({ tlv: first }, '')
  return first
}

export function currentIndex(): number {
  return here().index
}

/** The address of the site's entry just under this one; null at the site's first entry. */
export function pathUnder(): string | null {
  const { index, from } = here()
  return index > 0 ? from : null
}

/** A new entry, at `path` or, with none, at the same address. */
export function pushEntry(path?: string): void {
  const tlv: EntryState = { index: here().index + 1, from: location.pathname }
  history.pushState({ tlv }, '', path)
}

/** This entry at another address; its place in the trail stays. */
export function replaceEntry(path: string): void {
  history.replaceState({ tlv: here() }, '', path)
}

/** Runs `then` once no move of the site's own is on its way: at once, or when the last has ended. */
export function whenSettled(then: () => void): void {
  if (move) waiting.push(then)
  else then()
}

/** Goes to the site's entry number `target`. `done` runs there, or with false where the page stayed. */
export function travelTo(target: number, done?: (arrived: boolean) => void): void {
  whenSettled(() => {
    const by = target - currentIndex()
    if (by === 0) {
      done?.(true)
      return
    }
    move = { target, done, timer: setTimeout(() => end(false), LOST_MS) }
    history.go(by)
  })
}

function end(arrived: boolean): void {
  if (!move) return
  const { timer, done } = move
  clearTimeout(timer)
  move = null
  if (arrived) listeners.forEach((listener) => listener(true))
  done?.(arrived)
  while (!move && waiting.length) waiting.shift()?.()
}

/** Told of every arrival at an entry: `own` for a move of the site's, false for the browser's Back or
 *  Forward. */
export function onArrival(listener: (own: boolean) => void): void {
  listeners.push(listener)
}

function onPopState(): void {
  const at = currentIndex()
  if (!move) {
    listeners.forEach((listener) => listener(false))
    return
  }
  if (at === move.target) {
    end(true)
    return
  }
  const stopped = move
  clearTimeout(stopped.timer)
  stopped.timer = setTimeout(() => {
    if (move !== stopped) return
    stopped.timer = setTimeout(() => end(false), LOST_MS)
    history.go(stopped.target - currentIndex())
  }, STRAY_MS)
}

if (typeof window !== 'undefined') {
  here()
  window.addEventListener('popstate', onPopState)
}
