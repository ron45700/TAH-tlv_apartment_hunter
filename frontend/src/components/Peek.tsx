// The grid of closed cards, and the "peek" of a long press on one (DECISIONS #579), touch only: the post's
// information and whole text over a dimmed list, for as long as the finger is down; moving the finger
// scrolls it. It asks nothing of the server, marks nothing as viewed and leaves the address and the history
// alone. Nothing in it can be pressed, and a screen reader is not told of it: the same is in the opened post.
//
// The listeners are the browser's own, on the grid, and there from the start: Safari lets a page hold a
// finger's movement only when a non-passive `touchmove` was there as the touch began. Until the peek is
// open the handler only measures, so scrolling stays the browser's.
import { Fragment, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import {
  closedChips,
  formatEntry,
  formatFloor,
  formatPrice,
  kindLine,
  locationLine,
  relativeTime,
  roomsOpen,
  sizeOpen,
  withoutEntryWord,
  type StatText,
} from '../format'
import { GIVE_MS, HOLD_MS, isStill, scrolled } from '../peek'
import type { CardData, Colour } from '../types'
import { usePresence } from './usePresence'

const CLOSE_MS = 160 // as `.peek` in peek.css
/** What has a press of its own: "i", "הסתר", the foot's links and buttons. */
const NOT_FROM = '.info, .hidepill, .foot a, .foot button'

interface Hold {
  card: HTMLElement
  id: string
  x: number
  y: number
  /** Where the finger is while it waits: the scrolling begins from there. */
  lastY: number
  open: boolean
  /** Where the peek's text stands. */
  at: number
  timers: number[]
}

export function CardGrid({ cards, now, children }: { cards: CardData[]; now: Date; children: ReactNode }) {
  const grid = useRef<HTMLDivElement>(null)
  const [peeked, setPeeked] = useState<string | null>(null)
  const { box, drawn, shown } = usePresence<HTMLDivElement>(peeked !== null, CLOSE_MS)
  const text = useRef<HTMLDivElement>(null)
  const stopNow = useRef(() => {})

  useEffect(() => {
    const el = grid.current
    if (!el) return
    let hold: Hold | null = null
    let releasedAt = 0
    const stop = () => {
      if (!hold) return
      hold.timers.forEach((timer) => window.clearTimeout(timer))
      hold.card.classList.remove('is-held')
      if (hold.open) releasedAt = Date.now()
      hold = null
      document.body.classList.remove('is-holding')
      window.getSelection()?.removeAllRanges()
      setPeeked(null)
    }
    stopNow.current = stop
    const onStart = (event: TouchEvent) => {
      if (event.touches.length > 1) return stop()
      const from = event.target as Element
      const card = from.closest<HTMLElement>('.card[data-card]')
      if (!card || from.closest(NOT_FROM)) return
      stop()
      const { clientX: x, clientY: y } = event.touches[0]
      const held: Hold = { card, id: card.dataset.card as string, x, y, lastY: y, open: false, at: 0, timers: [] }
      hold = held
      // Safari begins a text selection from wherever it finds text, also outside the card
      document.body.classList.add('is-holding')
      held.timers.push(
        window.setTimeout(() => card.classList.add('is-held'), GIVE_MS),
        window.setTimeout(() => {
          held.open = true
          held.y = held.lastY
          card.classList.remove('is-held')
          window.getSelection()?.removeAllRanges()
          setPeeked(held.id)
        }, HOLD_MS),
      )
    }
    const onMove = (event: TouchEvent) => {
      if (!hold) return
      const { clientX: x, clientY: y } = event.touches[0]
      if (!hold.open) {
        if (!isStill(x - hold.x, y - hold.y)) stop()
        else hold.lastY = y
        return
      }
      if (event.cancelable) event.preventDefault() // the page under it does not move
      const words = text.current
      if (words) {
        hold.at = scrolled(hold.at, hold.y, y, words.scrollHeight - words.clientHeight)
        words.scrollTop = hold.at
      }
      hold.y = y
    }
    const onEnd = (event: TouchEvent) => {
      if (hold?.open && event.cancelable) event.preventDefault() // no click comes of it
      stop()
    }
    // the same release, where a browser sends the click all the same: it opens no post and no viewer
    const onClick = (event: MouseEvent) => {
      if (Date.now() - releasedAt > 400) return
      event.preventDefault()
      event.stopPropagation()
    }
    // a long press's own menu (Android); a mouse's stays
    const onMenu = (event: Event) => hold && event.preventDefault()
    const onHidden = () => document.hidden && stop()
    el.addEventListener('touchstart', onStart, { passive: true })
    el.addEventListener('touchmove', onMove, { passive: false })
    el.addEventListener('touchend', onEnd, { passive: false })
    el.addEventListener('touchcancel', stop)
    el.addEventListener('contextmenu', onMenu)
    // a second finger anywhere, not only on the grid
    const onSecond = (event: TouchEvent) => event.touches.length > 1 && stop()
    document.addEventListener('touchstart', onSecond, { passive: true })
    document.addEventListener('click', onClick, true)
    document.addEventListener('visibilitychange', onHidden)
    window.addEventListener('pagehide', stop)
    return () => {
      stop()
      el.removeEventListener('touchstart', onStart)
      el.removeEventListener('touchmove', onMove)
      el.removeEventListener('touchend', onEnd)
      el.removeEventListener('touchcancel', stop)
      el.removeEventListener('contextmenu', onMenu)
      document.removeEventListener('touchstart', onSecond)
      document.removeEventListener('click', onClick, true)
      document.removeEventListener('visibilitychange', onHidden)
      window.removeEventListener('pagehide', stop)
    }
  }, [])

  // a card that leaves the list takes its peek with it: its finger's release would never be heard
  const found = cards.find((card) => card.id === peeked)
  useEffect(() => {
    if (peeked !== null && !found) stopNow.current()
  }, [peeked, found])
  // the words stay while it closes
  const last = useRef<CardData | undefined>(undefined)
  if (found) last.current = found
  useLayoutEffect(() => {
    if (peeked !== null && text.current) text.current.scrollTop = 0
  }, [peeked, drawn])

  return (
    <>
      <div className="grid" ref={grid}>
        {children}
      </div>
      {drawn &&
        last.current &&
        createPortal(
          <div className={shown ? 'peek is-open' : 'peek'} ref={box} aria-hidden="true">
            <div className="peek-box" ref={text}>
              <PeekBody card={last.current} now={now} />
            </div>
          </div>,
          document.body,
        )}
    </>
  )
}

/** Many prices ("7,600/7,900/…", #95) may wrap after a slash, never inside a number. */
function breakable(price: string) {
  return price.split('/').map((part, n, all) => (
    <Fragment key={n}>
      {part}
      {n < all.length - 1 && <>/<wbr /></>}
    </Fragment>
  ))
}

/** What the closed card holds, without its photos and buttons, and the whole text. */
export function PeekBody({ card, now }: { card: CardData; now: Date }) {
  const kind = card.apartment_kind.value
  const line = kindLine(kind, card.evaluation.kind_marked, card.evaluation.option, card.post_nature === 'sublet_offer')
  const price = formatPrice(card.price)
  const entry = formatEntry(card)
  const sizeField = kind === 'room' && card.room_size_sqm.state === 'written' ? 'room_size_sqm' : 'size_sqm'
  return (
    <>
      <p className={line.unclear ? 'kind kind-unclear' : 'kind'}>{line.text}</p>
      <p className="peek-price">
        {price === null ? <span className="missing">אין מחיר</span> : <span className={`price c-${card.colours.price}`}>{breakable(price)}</span>}
      </p>
      <p className={`peek-loc c-${card.colours.areas}`}>{locationLine(card, card.source)}</p>
      <dl>
        <Fact label="חדרים" value={roomsOpen(kind, card.rooms)} colour={card.colours.rooms} />
        <Fact label="גודל" value={sizeOpen(kind, card.size_sqm, card.room_size_sqm)} colour={card.colours[sizeField]} />
        <Fact label="קומה" value={formatFloor(card.floor, card.building_floors)} colour={card.colours.floor} />
        <Fact
          label="כניסה"
          value={entry === null ? { text: 'אין תאריך כניסה', missing: true } : { text: withoutEntryWord(entry) }}
          colour={card.colours.entry_date}
        />
      </dl>
      <div className="peek-chips">
        {card.evaluation.women_only_icon && <span className="chip chip-women">נשים בלבד</span>}
        {closedChips(card, card.colours).map((chip) => (
          <span key={chip.field} className="chip c-green">
            {chip.text}
          </span>
        ))}
      </div>
      <p className="peek-when">פורסם {relativeTime(card.last_published_at, now)}</p>
      <p className="peek-text" dir="auto">
        {card.text}
      </p>
    </>
  )
}

function Fact({ label, value, colour }: { label: string; value: StatText; colour: Colour }) {
  return (
    <div>
      <dt>{label}</dt>
      <dd className={value.missing ? 'ns' : `c-${colour}`}>{value.text}</dd>
    </div>
  )
}
