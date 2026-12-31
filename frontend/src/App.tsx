// The site (PHASE_3.md 3.7 (f)): the list (home) with the filter bar, the opened post, and the
// screens of build step 5: sign-in, sign-up with a key, the forced password change and the
// profile page (its address is still /preferences, #564). A grid of cards on a desktop and a tablet, one card under the other on a phone
// (#303), in one centred column that grows with the screen (#347).
//
// The bar (3.7 (e)(ii)): for a signed-in user it opens on the saved preferences, for a guest empty
// (#315, #335); a change is temporary and "ההעדפות שלי" resets it. It lives in the tab's memory and
// `sessionStorage` (#330 point 14): a reload keeps a changed bar, a new visit starts again. It is sent
// with each list request and never saved (#335): preferences are saved on the profile page only.
//
// Build step 6 (3.7 (i)), signed-in only: viewed cards are faded and listed after the unviewed (the
// server's order, #62); an opened post marks its card viewed at once, and when the post closes the
// card takes its place below the unviewed ones (Ron, 2026-10-18). Both reports are sent from one window,
// over the list or the opened post alike (#551); a flag or a report says in words what it did (a partial
// flag offers a retry, #330 point 21) and the card leaves the list. A write on a post removed meanwhile
// (409) says so.
//
// 3.8: the admin's pages under /admin (screens/admin/), behind the same header.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ApiError, api } from './api'
import {
  barHeldCount,
  barOf,
  currentBar,
  emptyBar,
  refusalWords,
  sameBar,
  withBar,
  withRestored,
  withSaved,
  withShowAll,
  type Bar,
  type BarStanding,
  type BarState,
} from './bar'
import { ConfirmWindow, NoticeBar, ReportWindow, type Notice } from './components/actions'
import { BackToTop } from './components/BackToTop'
import { Card, type CardActions } from './components/Card'
import { CardGrid } from './components/Peek'
import { FilterBar } from './components/FilterBar'
import { Header } from './components/Header'
import { ListLine } from './components/PhoneBar'
import { Crossfade, ListSkeleton } from './components/Skeleton'
import { PostView, type PostActions } from './components/PostView'
import {
  PAGE,
  firstLoad,
  nextIds,
  withCardBack,
  withHidden,
  withPage,
  withViewedSettled,
  withoutCard,
  type Loaded,
} from './paging'
import { goHome, navigate, postPath, returnTo, setLeaveGuard, unsaved, useLeaveQuestion, useRoute } from './route'
import { DEFAULT_SORT, forgetListChoices, keepSort, keepViewedOnly, storedSort, storedViewedOnly, type Sort } from './sort'
import { PasswordScreen, SignIn, SignUp } from './screens/Account'
import { Admin } from './screens/admin/Admin'
import { Profile, ProfileTop } from './screens/Profile'
import type { CardData, FlagAnswer, Reference, SessionUser } from './types'

const LOADING_RETRY_MS = 2000
const PHONE = '(max-width: 699.98px)'
const BAR_KEY = 'tlv.bar'
const SHOW_HIDDEN_KEY = 'tlv.showHidden'

/** "הצגת מוסתרים" lives in the tab, as the bar does, and is never saved (#468, point 15). */
function storedShowHidden(): boolean {
  try {
    return sessionStorage.getItem(SHOW_HIDDEN_KEY) === '1'
  } catch {
    return false
  }
}

function keepShowHidden(show: boolean): void {
  try {
    sessionStorage.setItem(SHOW_HIDDEN_KEY, show ? '1' : '0')
  } catch {
    // the tab's memory only
  }
}

/** The bar kept for this tab, if it belongs to the same viewer (a username, or a guest), with the one
 *  "הצגת הכל" goes back to (#557). */
function storedBar(owner: string | null): BarState | null {
  try {
    const raw = sessionStorage.getItem(BAR_KEY)
    if (!raw) return null
    const kept = JSON.parse(raw) as { owner: string | null; bar: Bar; before?: Bar | null }
    if (kept.owner !== owner || !kept.bar) return null
    return { bar: currentBar(kept.bar), before: kept.before ? currentBar(kept.before) : null }
  } catch {
    return null
  }
}

function keepBar(owner: string | null, state: BarState): void {
  try {
    sessionStorage.setItem(BAR_KEY, JSON.stringify({ owner, ...state }))
  } catch {
    // a browser that keeps nothing: the bar lives in the tab's memory only
  }
}

function forgetBar(): void {
  try {
    sessionStorage.removeItem(BAR_KEY)
  } catch {
    // nothing kept
  }
}

export function App() {
  return (
    <>
      <Site />
      <LeaveWindow />
    </>
  )
}

/** Leaving a screen that would lose something asks here, whatever it is left by (#574). */
function LeaveWindow() {
  const question = useLeaveQuestion()
  return (
    question && (
      <ConfirmWindow
        title="לצאת בלי לשמור?"
        text={question.text}
        action="יציאה"
        onConfirm={question.leave}
        onCancel={question.stay}
      />
    )
  )
}

function Site() {
  const route = useRoute()
  const [user, setUser] = useState<SessionUser | null | undefined>(undefined)
  const [reference, setReference] = useState<Reference | null>(null)
  const [saved, setSaved] = useState<Bar | null>(null)
  const [barState, setBarState] = useState<BarState | null>(null)
  const bar = barState?.bar ?? null
  const [list, setList] = useState<Loaded | null>(null)
  const [failed, setFailed] = useState(false)
  const [barProblem, setBarProblem] = useState<string | null>(null)
  const [reloads, setReloads] = useState(0)
  const [notice, setNotice] = useState<Notice | null>(null)
  // the post whose report window is open (#551)
  const [reporting, setReporting] = useState<string | null>(null)
  // signing out asks first (#568); each press of the account button opens the profile on "כללי"
  const [signingOut, setSigningOut] = useState(false)
  const [profileVisits, setProfileVisits] = useState(0)
  // Hiding (#464–#466, #468): the server says whether the bar is on the saved preferences.
  const [showHidden, setShowHidden] = useState(storedShowHidden)
  const [hiding, setHiding] = useState<{ on: boolean; count: number } | null>(null)
  // The tab's two list choices (#543, #544): kept like "הצגת מוסתרים", never saved or part of the bar;
  // "רק נצפו" is a signed-in user's alone, a guest's is never sent.
  const [sort, setSort] = useState<Sort>(storedSort)
  const [viewedChoice, setViewedChoice] = useState(storedViewedOnly)
  // set by those two controls alone: the list that comes back from their change starts at the top
  const topAfterLoad = useRef(false)
  // under a phone's open panel the page does not move: the top is reached once it has closed (#556)
  const panelOpen = useRef(false)
  const topOnClose = useRef(false)
  const now = useNow()
  const phone = useMedia(PHONE)
  const viewedOnly = viewedChoice && !!user && !user.must_change_password
  const returnFocusTo = useRef<string | null>(null)

  useEffect(() => {
    api
      .session()
      .then((answer) => setUser(answer.user))
      .catch(() => setUser(null))
    api
      .reference()
      .then(setReference)
      .catch(() => setFailed(true))
  }, [])

  // The saved preferences of a signed-in user, and where the bar starts.
  const owner = user ? user.username : null
  useEffect(() => {
    if (user === undefined) return
    if (user === null || user.must_change_password) {
      setSaved(null)
      setBarState(storedBar(null) ?? withBar(emptyBar()))
      return
    }
    let live = true
    api
      .profile()
      .then((profile) => {
        if (!live) return
        const mine = barOf(profile)
        setSaved(mine)
        const kept = storedBar(user.username)
        setBarState(kept ? withRestored(kept, mine) : withBar(mine))
      })
      .catch(() => {
        if (!live) return
        setSaved(null)
        setBarState(withBar(emptyBar()))
      })
    return () => {
      live = false
    }
  }, [user])

  useEffect(() => {
    if (barState && user !== undefined) keepBar(owner, barState)
  }, [barState, owner, user])

  // The list follows the bar, a moment after the last change; an older request is dropped. A load
  // brings its whole order and its first cards (#376). Before the site's first grouping the API
  // answers "loading": the page keeps waiting and asks again (#380).
  const first = useRef(true)
  const onAdmin = route.name === 'admin' // the admin's pages show no card list
  useEffect(() => {
    if (!bar || onAdmin) return
    const controller = new AbortController()
    let retry = 0
    const timer = window.setTimeout(
      () => {
        api
          .cards(bar, PAGE, controller.signal, showHidden, sort, viewedOnly)
          .then((answer) => {
            setList({ ...firstLoad(answer), asked: { bar, showHidden, viewedOnly } })
            if (topAfterLoad.current) {
              // a shorter list makes the browser stop a smooth scroll half way: finish it, at once
              topAfterLoad.current = false
              if (!panelOpen.current) requestAnimationFrame(() => toTop('auto'))
            }
            setHiding(answer.hiding === undefined ? null : { on: answer.hiding, count: answer.hidden_count ?? 0 })
            setFailed(false)
            setBarProblem(null)
          })
          .catch((error) => {
            if (error instanceof DOMException) return
            if (error instanceof ApiError && error.refusal === 'loading') {
              retry = window.setTimeout(() => setReloads((n) => n + 1), LOADING_RETRY_MS)
            } else if (error instanceof ApiError && error.status === 422) setBarProblem(refusalWords(error.detail))
            else setFailed(true)
          })
      },
      first.current ? 0 : 250,
    )
    first.current = false
    return () => {
      window.clearTimeout(timer)
      window.clearTimeout(retry)
      controller.abort()
    }
  }, [bar, reloads, onAdmin, showHidden, sort, viewedOnly])

  useEffect(() => keepShowHidden(showHidden), [showHidden])
  useEffect(() => keepSort(sort), [sort])
  useEffect(() => keepViewedOnly(viewedChoice), [viewedChoice])

  // The next page of the load as its last cards come near the view (#376): the ids come from the
  // load's own order, so nothing is skipped or drawn twice. A page that fails is asked again.
  const paging = useRef(false)
  const [pageRetries, setPageRetries] = useState(0)
  const sentinel = useRef<HTMLDivElement>(null)
  const loadMore = useCallback(() => {
    if (!list?.asked || paging.current) return
    const ids = nextIds(list)
    if (ids.length === 0) return
    paging.current = true
    const from = list.order
    const { asked } = list // as its first cards were, also when the filter has changed since
    api
      .cardsById(asked.bar, ids, undefined, asked.showHidden, asked.viewedOnly)
      .then((page) => setList((current) => (current && current.order === from ? withPage(current, ids, page) : current)))
      .catch(() => window.setTimeout(() => setPageRetries((n) => n + 1), LOADING_RETRY_MS))
      .finally(() => {
        paging.current = false
      })
  }, [list])
  useEffect(() => {
    const target = sentinel.current
    if (!target || !list || list.next >= list.order.length) return
    const observer = new IntersectionObserver((entries) => entries.some((e) => e.isIntersecting) && loadMore(), {
      rootMargin: '0px 0px 150% 0px',
    })
    observer.observe(target)
    return () => observer.disconnect()
  }, [list, loadMore, pageRetries])

  const names = useMemo(() => new Map((reference?.areas ?? []).map((area) => [area.number, area.name])), [reference])

  const open = useCallback((id: string) => {
    returnFocusTo.current = id
    navigate(postPath(id))
  }, [])

  // A post opened from the list closes back to it, as the browser's back does; a post opened by its
  // own address becomes the list (#575).
  const close = useCallback(() => returnTo('/'), [])

  // Closing a post settles its card in the list: a card viewed meanwhile goes below the unviewed
  // ones, one marked as not viewed comes back up (Ron, 2026-10-18; #62). A post opened from the list
  // returns the focus to its card (#374), or, when the card moved, to the card now in its place, so
  // the page does not jump after it; a card that left the list meanwhile (a flag, a report) leaves
  // the focus where the page puts it.
  const onPost = route.name === 'post'
  const lastOpen = useRef<string | null>(null)
  const listNow = useRef(list)
  listNow.current = list
  const sortNow = useRef(sort)
  sortNow.current = sort
  const viewedNow = useRef(viewedOnly)
  viewedNow.current = viewedOnly
  useEffect(() => {
    if (route.name === 'post') lastOpen.current = route.id
  }, [route])
  useEffect(() => {
    if (onPost) return
    const closed = lastOpen.current
    lastOpen.current = null
    let id = returnFocusTo.current
    returnFocusTo.current = null
    const current = listNow.current
    if (closed && current) {
      const settled = withViewedSettled(current, closed, sortNow.current, viewedNow.current)
      if (settled !== current) {
        const was = current.cards.findIndex((card) => card.id === closed || card.post_ids.includes(closed))
        setList(settled)
        if (id !== null) id = settled.cards[was]?.id ?? null
      }
    }
    if (id === null) return
    const frame = requestAnimationFrame(() => {
      document.querySelector<HTMLAnchorElement>(`a.open[href="${postPath(id)}"]`)?.focus()
    })
    return () => cancelAnimationFrame(frame)
  }, [onPost])

  // --- build step 6: a signed-in user's writes on a card ---
  // A card the user flags or reports, or one found gone, leaves the list in place (#377).
  const removeCard = useCallback((id: string) => setList((current) => current && withoutCard(current, id)), [])
  const dismissNotice = useCallback(() => setNotice(null), [])
  const openPostId = route.name === 'post' ? route.id : null
  // the window belongs to the page it was opened on: the phone's Back closes it with the post
  useEffect(() => {
    setReporting(null)
    setSigningOut(false)
  }, [route.name, openPostId])
  // an answer that comes late closes only its own window and its own post
  const reportOver = useCallback((id: string) => setReporting((current) => (current === id ? null : current)), [])
  const openPostNow = useRef(openPostId)
  openPostNow.current = openPostId
  const closeReported = useCallback(
    (from: string | null) => {
      if (from !== null && openPostNow.current === from) close()
    },
    [close],
  )

  const flagDone = useCallback(
    (answer: FlagAnswer, retry: (id: string) => void) => {
      if (answer.flagged === answer.of) {
        setNotice({ text: 'המודעה סומנה כמשקרת והוסרה מהרשימה.' })
      } else {
        setNotice({
          text: `סומנו ${answer.flagged} מתוך ${answer.of} הפרסומים של המודעה: היא השתנתה בינתיים.`,
          retry: answer.remaining.length ? { label: 'נסו שוב', run: () => retry(answer.remaining[0]) } : undefined,
        })
      }
    },
    [],
  )

  const runFlag = useCallback(
    (id: string): Promise<void> => {
      setNotice(null)
      return api
        .flag(id)
        .then((answer) => {
          flagDone(answer, runFlag)
          if (answer.flagged > 0) removeCard(id)
          closeReported(openPostId)
        })
        .catch((error) => {
          if (error instanceof ApiError && error.refusal === 'gone') {
            setNotice({ text: 'המודעה כבר הוסרה מהרשימה בינתיים.' })
            removeCard(id)
            closeReported(openPostId)
          } else {
            setNotice({ text: 'הסימון לא נשמר. בדקו את החיבור ונסו שוב.', retry: { label: 'נסו שוב', run: () => runFlag(id) } })
          }
        })
        .finally(() => reportOver(id))
    },
    [closeReported, flagDone, openPostId, removeCard, reportOver],
  )

  // A "wrong classification" report: a refusal the user can answer stays in the window, in words.
  const runReport = useCallback(
    (id: string, fields: string[], note: string | null): Promise<void> =>
      api
        .report(id, fields, note)
        .then((answer) => {
          reportOver(id)
          setNotice({
            text: answer.removed
              ? 'הדיווח נשלח. המודעה הוסרה מהרשימה עד שהמנהל יבדוק אותה.'
              : 'הדיווח נשמר. המודעה עדיין ברשימה, והמנהל יטפל בה.',
          })
          if (!answer.removed) return
          removeCard(id)
          closeReported(openPostId)
        })
        .catch((error) => {
          if (!(error instanceof ApiError && error.refusal === 'gone')) throw error
          reportOver(id)
          setNotice({ text: 'המודעה כבר הוסרה מהרשימה בינתיים.' })
          removeCard(id)
          closeReported(openPostId)
        }),
    [closeReported, openPostId, removeCard, reportOver],
  )

  const markList = useCallback((postIds: string[], viewed: boolean) => {
    setList((current) =>
      current && {
        ...current,
        cards: current.cards.map((card) => (card.post_ids.some((id) => postIds.includes(id)) ? { ...card, viewed } : card)),
      },
    )
  }, [])

  // "הסתר": on the saved preferences with the switch off, the card leaves the list in place, the
  // count one less, with "בטל הסתרה" in the notice to bring it back where it was; elsewhere it stays,
  // tagged "מוסתרת" (#468, points 13–15). From the opened post, a card that leaves closes the post.
  const listNowForHide = useRef(list)
  listNowForHide.current = list
  const leavesWhenHidden = viewedOnly || (hiding?.on === true && !showHidden)
  const unhideCard = useCallback((id: string, back?: { card: CardData; at: number; bar?: Bar }) => {
    api
      .unhide(id)
      .then(() => {
        setHiding((current) => current && { ...current, count: Math.max(0, current.count - 1) })
        if (back) {
          setNotice(null)
          // into the list it was taken from; one asked with another filter since has its own answer
          setList((current) => {
            if (!current) return current
            const same = !back.bar || !current.asked || sameBar(back.bar, current.asked.bar)
            return withHidden(same ? withCardBack(current, back.card, back.at) : current, id, false)
          })
        } else setList((current) => current && withHidden(current, id, false))
      })
      .catch((error) => {
        if (error instanceof ApiError && error.refusal === 'gone') setNotice({ text: 'המודעה כבר הוסרה מהרשימה בינתיים.' })
        else setNotice({ text: 'ביטול ההסתרה לא נשמר. בדקו את החיבור ונסו שוב.' })
      })
  }, [])
  const hideCard = useCallback(
    (id: string) => {
      const current = listNowForHide.current
      const at = current ? current.cards.findIndex((card) => card.id === id || card.post_ids.includes(id)) : -1
      const card = at >= 0 && current ? current.cards[at] : undefined
      api
        .hide(id)
        .then(() => {
          setHiding((was) => was && { ...was, count: was.count + 1 })
          if (leavesWhenHidden) {
            removeCard(id)
            setNotice({
              text: 'המודעה הוסתרה.',
              undo: true,
              retry: { label: 'בטל הסתרה', run: () => unhideCard(id, card ? { card, at, bar: current?.asked?.bar } : undefined) },
            })
            if (openPostId) close()
          } else setList((list) => list && withHidden(list, id, true))
        })
        .catch((error) => {
          if (error instanceof ApiError && error.refusal === 'gone') {
            setNotice({ text: 'המודעה כבר הוסרה מהרשימה בינתיים.' })
            removeCard(id)
            if (openPostId) close()
          } else setNotice({ text: 'ההסתרה לא נשמרה. בדקו את החיבור ונסו שוב.', retry: { label: 'נסו שוב', run: () => hideCard(id) } })
        })
    },
    [close, leavesWhenHidden, openPostId, removeCard, unhideCard],
  )

  const signedInUser = user && !user.must_change_password ? user : null
  const cardActions: CardActions | undefined = useMemo(
    () =>
      signedInUser
        ? {
            onReport: setReporting,
            onHide: hideCard,
            onUnhide: (id) => unhideCard(id),
          }
        : undefined,
    [signedInUser, hideCard, unhideCard],
  )
  const postActions: PostActions | undefined =
    signedInUser && reference
      ? {
          onViewed: markList,
          onReport: setReporting,
          onGone: () => {
            setNotice({ text: 'המודעה כבר הוסרה מהרשימה בינתיים.' })
            if (openPostId) removeCard(openPostId)
            close()
          },
          onHide: hideCard,
          onUnhide: (id) => unhideCard(id),
        }
      : undefined

  const forgetChoices = useCallback(() => {
    forgetListChoices() // signing in or out clears the sort and "רק נצפו" (#545)
    setSort(DEFAULT_SORT)
    setViewedChoice(false)
  }, [])

  const signedIn = useCallback((next: SessionUser) => {
    forgetBar() // the bar opens on the saved preferences (#335)
    forgetChoices()
    setBarState(null)
    setUser(next)
    navigate(next.must_change_password ? '/password' : '/', { replace: true })
  }, [forgetChoices])

  const signOut = useCallback(() => {
    setSigningOut(false)
    setLeaveGuard(null) // the question asked already said what is lost
    api
      .signOut()
      .catch(() => undefined)
      .finally(() => {
        forgetBar()
        forgetChoices()
        setBarState(null)
        setUser(null)
        navigate('/', { replace: true })
      })
  }, [forgetChoices])

  const savedBefore = useRef(saved)
  savedBefore.current = saved
  const savedNow = useCallback((next: Bar) => {
    // A bar that stood on the saved preferences follows them; a changed one stays as it is.
    const was = savedBefore.current
    savedBefore.current = next
    setBarState((state) => state && was && withSaved(state, was, next))
    setSaved(next)
  }, [])

  // Where a screen needs a signed-in user, or a guest, the address follows.
  const passwordDue = user?.must_change_password === true
  useEffect(() => {
    if (user === undefined) return
    if (passwordDue && route.name !== 'password') navigate('/password', { replace: true })
    else if (!user && (route.name === 'preferences' || route.name === 'password')) navigate('/sign-in', { replace: true })
    else if (user && (route.name === 'sign-in' || route.name === 'sign-up')) navigate('/', { replace: true })
  }, [user, passwordDue, route.name])

  // What sticks at the top of the list is kept clear of the focus (WCAG 2.4.11): a focused card is
  // scrolled below it. On a phone that is the bar alone, wider the header and the bar together.
  const stack = useRef<HTMLDivElement>(null)
  const barReady = bar !== null && reference !== null
  useEffect(() => {
    const element = phone ? stack.current?.querySelector<HTMLElement>('.filterbar') : stack.current
    if (!element) return
    const root = document.documentElement
    const observer = new ResizeObserver(() => root.style.setProperty('scroll-padding-top', `${element.offsetHeight}px`))
    observer.observe(element)
    return () => {
      observer.disconnect()
      root.style.removeProperty('scroll-padding-top')
    }
  }, [phone, barReady, route.name])

  const changeBar = useCallback((next: Bar) => setBarState(withBar(next)), [])
  const resetBar = () => saved && changeBar(saved)
  const goTop = () => {
    topAfterLoad.current = true
    if (panelOpen.current) topOnClose.current = true
    else toTop()
  }
  const onPanel = useCallback((open: boolean) => {
    panelOpen.current = open
    if (open || !topOnClose.current) return
    topOnClose.current = false
    toTop()
  }, [])

  const askSignOut = () => setSigningOut(true)
  // the logo shows the list from its top (#576), also when the list is on the screen already
  const home = () => goHome(() => requestAnimationFrame(() => requestAnimationFrame(() => toTop('auto'))))
  const signOutWindow = user && signingOut && (
    <ConfirmWindow
      title="להתנתק מהחשבון?"
      text={[unsaved()?.signOut, 'כדי להיכנס שוב צריך שם משתמש וסיסמה.'].filter(Boolean).join(' ')}
      action="התנתקות"
      onConfirm={signOut}
      onCancel={() => setSigningOut(false)}
    />
  )
  const header = (
    <>
      <Header user={user} onProfile={() => setProfileVisits((n) => n + 1)} onSignOut={askSignOut} onHome={home} />
      {signOutWindow}
    </>
  )

  if (passwordDue || (user && route.name === 'password')) {
    return (
      <>
        {header}
        <PasswordScreen forced={passwordDue} onChanged={setUser} onSignOut={askSignOut} />
      </>
    )
  }
  if (!user && route.name === 'sign-in') {
    return (
      <>
        {header}
        <SignIn onSignedIn={signedIn} />
      </>
    )
  }
  if (!user && route.name === 'sign-up') {
    return (
      <>
        {header}
        <SignUp onSignedIn={signedIn} />
      </>
    )
  }
  if (route.name === 'admin') {
    return (
      <>
        {header}
        <Admin user={user} page={route.page} id={route.id} names={names} groups={reference?.area_groups ?? []} now={now} />
      </>
    )
  }
  if (route.name === 'preferences' || route.name === 'password') {
    return (
      <>
        {/* on a phone the page's own title row stands in the header's place (#572) */}
        {phone ? signOutWindow : header}
        {user && saved && reference ? (
          <Profile
            saved={saved}
            onSaved={savedNow}
            groups={reference.area_groups}
            names={names}
            admin={user.is_admin}
            visit={profileVisits}
            onSignOut={askSignOut}
          />
        ) : (
          <main className="profile">
            <ProfileTop />
            <p className="empty">טוען…</p>
          </main>
        )}
      </>
    )
  }

  const standing: BarStanding = !user || !saved || !bar ? 'guest' : sameBar(bar, saved) ? 'saved' : 'changed'
  const hidden =
    signedInUser && hiding?.on && !viewedOnly ? { count: hiding.count, show: showHidden } : undefined
  const noList = !list && (failed || barProblem !== null) // nothing came, and nothing will by itself
  const openId = route.name === 'post' ? route.id : null
  const openCard = openId ? list?.cards.find((card) => card.post_ids.includes(openId)) : undefined

  return (
    <>
      {/* the header and the bar stay at the top together wider than a phone (Ron, 2026-10-18) */}
      <div className="topstack" ref={stack}>
        {header}
        {bar && reference ? (
          <FilterBar
            bar={bar}
            onChange={changeBar}
            standing={standing}
            onReset={resetBar}
            count={list ? list.count : null}
            error={barProblem}
            groups={reference.area_groups}
            names={names}
            phone={phone}
            hidden={hidden && { ...hidden, onShow: setShowHidden }}
            sort={sort}
            onSort={(next) => {
              setSort(next)
              goTop()
            }}
            viewed={
              signedInUser
                ? {
                    on: viewedOnly,
                    onChange: (on) => {
                      setViewedChoice(on)
                      goTop()
                    },
                  }
                : undefined
            }
            showAll={
              signedInUser && saved
                ? {
                    on: barState?.before != null,
                    onChange: (on) => setBarState((state) => state && withShowAll(state, on, saved)),
                  }
                : undefined
            }
            onPanel={onPanel}
          />
        ) : (
          <div className={`filterbar is-waiting${user ? ' is-user' : ''}`} aria-hidden="true" />
        )}
      </div>
      <main className="shell">
        {phone && (
          <ListLine
            count={list ? list.count : null}
            standing={standing}
            viewedOnly={viewedOnly}
            sort={sort}
            hidden={hidden}
            error={barProblem}
            onReset={resetBar}
          />
        )}
        <Crossfade ready={!!list || noList} cross={!!list && list.cards.length > 0} skeleton={<ListSkeleton />}>
        {!list ? (
          noList && (
            <p className="empty">
              {failed
                ? 'לא הצלחנו לטעון את המודעות. בדקו שהאתר פועל ורעננו את הדף.'
                : 'הסינון הזה לא תקין. תקנו אותו כדי לראות מודעות.'}
            </p>
          )
        ) : list.cards.length === 0 ? (
          <p className="empty">
            {viewedOnly
              ? 'אין מודעות שנצפו ומתאימות לסינון הנוכחי.'
              : bar && !bar.room.enabled && !bar.whole_apartment.enabled
              ? 'בחרו חדר בדירת שותפים או דירה שלמה כדי לראות מודעות.'
              : bar && barHeldCount(bar) > 0
                ? 'אין מודעה שמתאימה לסינון. נסו לנקות אחד הערכים.'
                : 'אין כרגע מודעות להצגה.'}
          </p>
        ) : (
          <>
            <CardGrid cards={list.cards} now={now}>
              {list.cards.map((card) => (
                <Card key={card.id} card={card} asked={list.asked?.bar ?? bar ?? emptyBar()} now={now} onOpen={open} actions={cardActions} faded={!viewedOnly} />
              ))}
            </CardGrid>
            {list.next < list.order.length && <div ref={sentinel} className="sentinel" aria-hidden="true" />}
          </>
        )}
        </Crossfade>
      </main>
      {openId && <PostView id={openId} card={openCard} now={now} phone={phone} onClose={close} actions={postActions} />}
      {signedInUser && reference && reporting && (
        <ReportWindow
          key={reporting}
          fields={reference.reportable_fields}
          onLied={() => runFlag(reporting)}
          onMisclassified={(fields, note) => runReport(reporting, fields, note)}
          onCancel={() => setReporting(null)}
        />
      )}
      {phone && !openId && !notice && <BackToTop />}
      <NoticeBar notice={notice} onDismiss={dismissNotice} />
    </>
  )
}

/** A changed sort or "רק נצפו" brings the user to the top, where the new order begins; only these
 *  two controls do (not the filter, not "הצגת מוסתרים"). The focus stays on the control. */
function toTop(behavior?: ScrollBehavior): void {
  const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  window.scrollTo({ top: 0, behavior: behavior ?? (still ? 'auto' : 'smooth') })
}

/** The relative times move on once a minute. */
function useNow(): Date {
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 60_000)
    return () => window.clearInterval(timer)
  }, [])
  return now
}

function useMedia(query: string): boolean {
  const [matches, setMatches] = useState(() => window.matchMedia(query).matches)
  useEffect(() => {
    const media = window.matchMedia(query)
    const update = () => setMatches(media.matches)
    media.addEventListener('change', update)
    return () => media.removeEventListener('change', update)
  }, [query])
  return matches
}
