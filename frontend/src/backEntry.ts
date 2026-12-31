// The one history entry of what lies over the list: the photo viewer (DECISIONS #542) and the phone's
// filter and sort panels (#555). Opening pushes an entry at the same address, so the phone's Back closes
// it and stays on the list; closing any other way goes back through that entry, so none is left behind.
// The entry takes its place in the site's trail (`siteHistory.ts`): a press while the last one is still
// leaving waits for it, so its late `popstate` never closes what was opened meanwhile.
import { currentIndex, onArrival, pushEntry, travelTo, whenSettled } from './siteHistory'

interface Entry {
  owner: object
  onPop: () => void
  /** Its place in the trail; null until it is in the history. */
  index: number | null
}

let active: Entry | null = null

/** Opens `owner`'s entry; `onPop` runs when the browser leaves it (Back). One at a time. */
export function enterBack(owner: object, onPop: () => void): void {
  if (active) return
  const entry: Entry = { owner, onPop, index: null }
  active = entry
  whenSettled(() => {
    if (active !== entry) return // closed again before the last one had gone
    // the page stays where it is when the entry is left, whatever scrolled meanwhile
    history.scrollRestoration = 'manual'
    pushEntry()
    entry.index = currentIndex()
  })
}

/** Closes the entry `owner` opened, if it is still open; false when it was already left. */
export function leaveBack(owner: object): boolean {
  if (!active || active.owner !== owner) return false
  const { index } = active
  active = null
  if (index !== null) {
    // only while the page still stands on it: a screen opened over it, or a Back of the user's, went on
    whenSettled(() => {
      if (currentIndex() === index) travelTo(index - 1)
    })
  }
  return true
}

onArrival(() => {
  history.scrollRestoration = 'auto'
  if (!active || active.index === null || currentIndex() >= active.index) return
  const entry = active
  active = null
  entry.onPop()
})
