// The page's addresses (PHASE_3.md 3.7 (f), (k): no router library): the list, /post/<id> (its own
// address, so the browser's back closes it), the screens of build step 5: /sign-in, /sign-up,
// /password and /preferences, and the admin's pages under /admin (3.8).
//
// A screen that would lose something (the profile's unsaved changes, a password typed) sets a guard: a link
// inside the site and the browser's back and forward ask first, in the site's own window (#574; drawn by
// App); a reload and closing the tab ask in the browser's (3.7 (e)(iii)). The history itself is
// `siteHistory.ts`'s.
import { useMemo, useSyncExternalStore } from 'react'
import { currentIndex, onArrival, pathUnder, pushEntry, replaceEntry, travelTo, whenSettled } from './siteHistory'

export type Route =
  | { name: 'list' }
  | { name: 'post'; id: string }
  | { name: 'sign-in' }
  | { name: 'sign-up' }
  | { name: 'password' }
  | { name: 'preferences' }
  | { name: 'admin'; page: AdminPage; id?: string }

/** The admin's pages (3.8 (c)): /admin, /admin/<page>, /admin/post/<id>. */
export const ADMIN_PAGES = [
  'overview',
  'rejected',
  'pending',
  'flags',
  'reports',
  'corrections',
  'archive',
  'analysis',
  'schedule',
  'keys',
  'users',
] as const
export type AdminPage = (typeof ADMIN_PAGES)[number] | 'post'
type ListedPage = (typeof ADMIN_PAGES)[number]

/** The admin's three sections and their pages, in the nav's order (#483). A post's page is the
 *  first section's. */
export const ADMIN_SECTIONS: readonly { name: string; pages: readonly ListedPage[] }[] = [
  { name: 'posts', pages: ['overview', 'rejected', 'pending', 'flags', 'reports', 'corrections', 'archive'] },
  { name: 'analysis', pages: ['analysis'] },
  { name: 'system', pages: ['schedule', 'keys', 'users'] },
]

export function sectionOf(page: AdminPage): (typeof ADMIN_SECTIONS)[number] {
  return ADMIN_SECTIONS.find((section) => page !== 'post' && section.pages.includes(page)) ?? ADMIN_SECTIONS[0]
}

const SCREENS = ['sign-in', 'sign-up', 'password', 'preferences'] as const

export function adminPath(page: AdminPage, id?: string): string {
  if (page === 'post') return `/admin/post/${encodeURIComponent(id ?? '')}`
  return page === 'overview' ? '/admin' : `/admin/${page}`
}

export function parseRoute(pathname: string): Route {
  const match = /^\/post\/([^/]+)\/?$/.exec(pathname)
  if (match) return { name: 'post', id: decodeURIComponent(match[1]) }
  const adminPost = /^\/admin\/post\/([^/]+)\/?$/.exec(pathname)
  if (adminPost) return { name: 'admin', page: 'post', id: decodeURIComponent(adminPost[1]) }
  const admin = /^\/admin(?:\/([a-z]+))?\/?$/.exec(pathname)
  if (admin) {
    const page = ADMIN_PAGES.find((name) => name === (admin[1] ?? 'overview'))
    if (page) return { name: 'admin', page }
  }
  const screen = SCREENS.find((name) => pathname.replace(/\/$/, '') === `/${name}`)
  return screen ? { name: screen } : { name: 'list' }
}

export function postPath(id: string): string {
  return `/post/${encodeURIComponent(id)}`
}

const listeners = new Set<() => void>()

/** What leaving the screen would lose. */
export interface LeaveGuard {
  /** Whether there is something to lose now. */
  dirty: () => boolean
  /** The leave question's text. */
  text: string
  /** The sentence the sign-out question starts with, in place of a second question (#568). */
  signOut: string
}

let guard: LeaveGuard | null = null
const onSite = typeof location !== 'undefined'
let shownPath = onSite ? location.pathname : '/'
/** The place of the screen shown in the site's trail. */
let shownIndex = onSite ? currentIndex() : 0

/** While set, leaving asks first. */
export function setLeaveGuard(next: LeaveGuard | null): void {
  guard = next
}

/** The guard, when leaving now would lose something. */
export function unsaved(): LeaveGuard | null {
  return guard?.dirty() ? guard : null
}

/** The leave question on the screen; one at a time. */
export interface LeaveQuestion {
  text: string
  leave: () => void
  stay: () => void
}
let question: LeaveQuestion | null = null

function setQuestion(next: LeaveQuestion | null): void {
  question = next
  listeners.forEach((listener) => listener())
}

/** Runs `go` at once, or after "יציאה" when there is something to lose. While the question is open
 *  nothing else leaves: its first `go` stays the one it asks about. */
function leaving(go: () => void): void {
  const lost = unsaved()
  if (!lost) {
    go()
    return
  }
  if (question) return
  setQuestion({
    text: lost.text,
    leave: () => {
      guard = null
      setQuestion(null)
      go()
    },
    stay: () => setQuestion(null),
  })
}

/** The screen of the address on the bar. */
function show(): void {
  shownIndex = currentIndex()
  if (location.pathname === shownPath) return
  guard = null
  shownPath = location.pathname
  listeners.forEach((listener) => listener())
}

function replaceWith(path: string): void {
  if (location.pathname !== path) replaceEntry(path)
  show()
}

export function navigate(path: string, { replace = false }: { replace?: boolean } = {}): void {
  whenSettled(() => {
    if (path === location.pathname) return
    leaving(() => {
      if (replace) replaceEntry(path)
      else pushEntry(path)
      show()
    })
  })
}

/** "חזרה" to the screen at `path` (#575): back in the history when it is the entry just under this one;
 *  otherwise (opened by its address, or from another screen) this entry becomes it. */
export function returnTo(path: string): void {
  whenSettled(() => {
    if (path === location.pathname) return
    leaving(() => {
      if (pathUnder() === path) travelTo(currentIndex() - 1, () => replaceWith(path))
      else replaceWith(path)
    })
  })
}

/** The logo (#576): the site's first entry in this tab, with the list on it, so the next Back leaves the
 *  site. `then` runs once the list is there. */
export function goHome(then: () => void): void {
  whenSettled(() =>
    leaving(() =>
      travelTo(0, () => {
        replaceWith('/')
        then()
      }),
    ),
  )
}

if (typeof window !== 'undefined') {
  onArrival((own) => {
    if (own) return // whoever made the move shows what it leads to
    if (location.pathname !== shownPath && unsaved()) {
      // the browser has moved already: first back to the screen shown, address and history alike
      const wanted = currentIndex()
      travelTo(shownIndex)
      leaving(() => travelTo(wanted, show))
      return
    }
    show()
  })
  window.addEventListener('beforeunload', (event) => {
    if (unsaved()) event.preventDefault()
  })
}

export function openQuestion(): LeaveQuestion | null {
  return question
}

export function useLeaveQuestion(): LeaveQuestion | null {
  return useSyncExternalStore(subscribe, openQuestion)
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

/** The address of the screen shown. While the leave question brings the browser back to it, the address
 *  bar is for a moment another's: the screen, and what was typed in it, must not follow. */
export function screenPath(): string {
  return shownPath
}

export function useRoute(): Route {
  const path = useSyncExternalStore(subscribe, screenPath)
  return useMemo(() => parseRoute(path), [path])
}
