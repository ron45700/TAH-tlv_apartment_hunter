// The one history entry of what lies over the list: the photo viewer (DECISIONS #542) and the phone's
// filter and sort panels (#555). Opening pushes an entry at the same address, so the phone's Back closes
// it and stays on the list; closing any other way goes back through that entry, so none is left behind.
//
// `history.back()` ends a moment later, by a `popstate`. Something opened inside that moment (fast
// presses) waits for it and pushes its entry then, so the late `popstate` never closes it. `route.ts`
// is not involved: its own popstate re-reads an address that did not change.

interface Entry {
  owner: object
  onPop: () => void
}

let active: Entry | null = null
/** Whether `active`'s entry is in the history yet. */
let pushed = false
/** A `history.back()` of ours whose `popstate` has not come. */
let leaving = false

function push(): void {
  // the page stays where it is when the entry is left, whatever scrolled meanwhile
  history.scrollRestoration = 'manual'
  history.pushState({ tlvViewer: true }, '')
  pushed = true
}

/** Opens `owner`'s entry; `onPop` runs when the browser leaves it (Back). One at a time. */
export function enterBack(owner: object, onPop: () => void): void {
  if (active) return
  active = { owner, onPop }
  if (leaving) return // pushed when the last one has gone
  push()
}

/** Closes the entry `owner` opened, if it is still open; false when it was already left. */
export function leaveBack(owner: object): boolean {
  if (!active || active.owner !== owner) return false
  active = null
  if (!pushed) return true
  pushed = false
  leaving = true
  history.back()
  return true
}

/** The browser went back (or forward). */
export function onPopState(): void {
  history.scrollRestoration = 'auto'
  if (leaving) {
    leaving = false
    if (active) push()
    return
  }
  if (!active || !pushed) return
  const entry = active
  active = null
  pushed = false
  entry.onPop()
}

if (typeof window !== 'undefined') window.addEventListener('popstate', onPopState)
