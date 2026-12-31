// A browser's tab for the tests of the site's history: entries, one of them on the screen, and moves that
// end only when `arrive` lets them, as a browser's do. Under the site's entries lies another site's.
import { vi } from 'vitest'

export function fakeTab(path: string, state: unknown = null) {
  let entries: { path: string; state: unknown }[] = [
    { path: 'other site', state: null },
    { path, state },
  ]
  let at = 1
  let owed: number[] = []
  let left = false
  const heard: (() => void)[] = []
  vi.stubGlobal('window', {
    addEventListener: (type: string, fn: () => void) => void (type === 'popstate' && heard.push(fn)),
  })
  vi.stubGlobal('location', {
    get pathname() {
      return entries[at].path
    },
  })
  vi.stubGlobal('history', {
    scrollRestoration: 'auto',
    get state() {
      return entries[at].state
    },
    pushState: (next: unknown, _: string, to?: string) => {
      entries = [...entries.slice(0, at + 1), { path: to ?? entries[at].path, state: next }]
      at += 1
    },
    replaceState: (next: unknown, _: string, to?: string) => {
      entries[at] = { path: to ?? entries[at].path, state: next }
    },
    go: (by: number) => void owed.push(by),
  })
  /** One owed move ends. */
  const step = () => {
    const by = owed.shift()
    if (by === undefined || at + by < 0 || at + by >= entries.length) return
    at += by
    if (at === 0) left = true
    else heard.forEach((fn) => fn())
  }
  return {
    /** The user presses the browser's Back or Forward. */
    back: () => void owed.push(-1),
    forward: () => void owed.push(1),
    step,
    /** Every owed move ends, and those they lead to. */
    arrive: () => {
      while (owed.length) step()
    },
    /** The page is loaded again: the entries stay, the page's memory goes. */
    reload: () => {
      heard.length = 0
      owed = []
      vi.resetModules()
    },
    left: () => left,
    paths: () => entries.slice(1).map((entry) => entry.path),
    /** Which of the site's entries is on the screen, from 0. */
    at: () => at - 1,
    path: () => entries[at].path,
  }
}
export type FakeTab = ReturnType<typeof fakeTab>
