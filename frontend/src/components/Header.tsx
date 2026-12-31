// The header (#333, #334, #342): its own cool tint, the user area at the right, the logo at the left,
// the one deliberate exception to "nothing on the left" (#324). A guest sees "התחבר" and "הירשם",
// pills of one height (#343). A signed-in user sees the account button (#563): a round avatar with the
// username's first letter on a sky-to-teal gradient, the username and a chevron, in one pill at every
// size. The chevron's menu: "מעבר לפרופיל", the admin's "ניהול" (3.8 (a)) and "התנתק", which asks first.
import { useEffect, useId, useRef, useState, type MouseEvent } from 'react'
import { navigate } from '../route'
import type { SessionUser } from '../types'

interface Props {
  /** `undefined` while the session is read: the area stays empty, so nothing jumps. */
  user: SessionUser | null | undefined
  /** The profile is opened: on its first tab, also when it is on the screen already. */
  onProfile: () => void
  /** Asks first (#568). */
  onSignOut: () => void
  /** The logo (#576). */
  onHome: () => void
}

/** A press that stays in this tab. */
function plain(event: MouseEvent): boolean {
  return !(event.metaKey || event.ctrlKey || event.shiftKey || event.button !== 0)
}

function go(path: string) {
  return (event: MouseEvent) => {
    if (!plain(event)) return
    event.preventDefault()
    navigate(path)
  }
}

export function Header({ user, onProfile, onSignOut, onHome }: Props) {
  return (
    <header className="appbar">
      <div className="shell appbar-row">
        <div className="userarea">
          {user === null && (
            <>
              <a className="pill pill-primary" href="/sign-in" onClick={go('/sign-in')}>
                התחבר
              </a>
              <a className="pill" href="/sign-up" onClick={go('/sign-up')}>
                הירשם
              </a>
            </>
          )}
          {user && <AccountButton user={user} onProfile={onProfile} onSignOut={onSignOut} />}
        </div>
        <a
          className="logo"
          href="/"
          onClick={(event) => {
            if (!plain(event)) return
            event.preventDefault()
            onHome()
          }}
          aria-label="TLV Apartment Hunter, לעמוד הראשי"
          dir="ltr"
        >
          <LogoMark />
          <span className="word">
            <span className="w1">TLV</span>{' '}
            <span className="w2">Apartment Hunter</span>
          </span>
        </a>
      </div>
    </header>
  )
}

/** The account button (#563): one pill, two controls. The avatar and the name go to the profile; the
 *  chevron opens the menu. While a password change is due there is no profile to go to, only signing out. */
function AccountButton({ user, onProfile, onSignOut }: { user: SessionUser } & Omit<Props, 'user' | 'onHome'>) {
  const [open, setOpen] = useState(false)
  const box = useRef<HTMLDivElement>(null)
  const chevron = useRef<HTMLButtonElement>(null)
  const menu = useRef<HTMLDivElement>(null)
  const menuId = useId()
  useEffect(() => {
    if (!open) return
    const items = () => [...(menu.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? [])]
    items()[0]?.focus({ preventScroll: true })
    const onDown = (event: PointerEvent) => {
      if (!box.current?.contains(event.target as Node)) setOpen(false)
    }
    const onKey = (event: KeyboardEvent) => {
      const list = items()
      const at = list.indexOf(document.activeElement as HTMLElement)
      const to = { ArrowDown: at + 1, ArrowUp: at - 1, Home: 0, End: -1 }[event.key]
      if (to !== undefined) {
        event.preventDefault()
        list[(to + list.length) % list.length]?.focus()
      } else if (event.key === 'Tab') setOpen(false)
      else if (event.key === 'Escape') {
        setOpen(false)
        chevron.current?.focus()
      }
    }
    document.addEventListener('pointerdown', onDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('pointerdown', onDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])
  const free = !user.must_change_password
  const profile = free ? '/preferences' : '/password'
  const toProfile = (event: MouseEvent) => {
    setOpen(false)
    if (plain(event)) onProfile()
    go(profile)(event)
  }
  const letter = user.username.slice(0, 1).toUpperCase()
  return (
    <div className="usermenu" ref={box}>
      <div className="userpill">
        <a className="userpill-me" href={profile} aria-label={`${user.username}, הפרופיל שלי`} onClick={toProfile}>
          {/* the letter is drawn by CSS, so the name starts with the username shown (#374) */}
          <span className="avatar" aria-hidden="true" data-letter={letter} />
          <span className="username" dir="ltr">
            {user.username}
          </span>
        </a>
        <button
          ref={chevron}
          type="button"
          className="userpill-more"
          aria-haspopup="menu"
          aria-expanded={open}
          aria-controls={open ? menuId : undefined}
          aria-label="תפריט החשבון"
          onClick={() => setOpen((value) => !value)}
        >
          <span className="chev" aria-hidden="true" />
        </button>
      </div>
      {open && (
        <div className="menu" role="menu" id={menuId} ref={menu} aria-label="תפריט החשבון">
          {free && (
            <a role="menuitem" href="/preferences" onClick={toProfile}>
              מעבר לפרופיל
            </a>
          )}
          {user.is_admin && free && (
            <a
              role="menuitem"
              href="/admin"
              onClick={(event) => {
                setOpen(false)
                go('/admin')(event)
              }}
            >
              ניהול
            </a>
          )}
          <button
            role="menuitem"
            type="button"
            className="is-out"
            onClick={() => {
              chevron.current?.focus() // the question gives the focus back here
              setOpen(false)
              onSignOut()
            }}
          >
            התנתק
          </button>
        </div>
      )}
    </div>
  )
}

/** The mark: three white-city blocks with their windows, over the sea's line, on a sky-to-teal
 *  tile. Light and cool (#333). The same drawing is public/favicon.svg. */
export function LogoMark() {
  return (
    <svg className="mark" width="44" height="44" viewBox="0 0 44 44" aria-hidden="true">
      <defs>
        <linearGradient id="logo-sky" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#c7ecfb" />
          <stop offset="1" stopColor="#5fd8c6" />
        </linearGradient>
      </defs>
      <rect x="1" y="1" width="42" height="42" rx="12" fill="url(#logo-sky)" />
      <circle cx="33.5" cy="11" r="3.2" fill="#ffffff" fillOpacity=".9" />
      <path d="M8 32V20.5l6.5-3.5V32z M16.5 32V12.5l8-4V32z M26.5 32V17l9 3.2V32z" fill="#ffffff" />
      <path
        d="M10.5 22.5h2M10.5 26h2M19.5 14h2M19.5 17.5h2M19.5 21h2M19.5 24.5h2M29.5 21.5h3M29.5 25h3"
        stroke="#7cc9d9"
        strokeWidth="1.6"
        strokeLinecap="round"
      />
      <path
        d="M5 36.5c4-2.4 7-2.4 11 0s7 2.4 11 0 7-2.4 12 0"
        stroke="#0e7490"
        strokeWidth="2.2"
        fill="none"
        strokeLinecap="round"
      />
    </svg>
  )
}
