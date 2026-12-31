// The "i" over the photo's top-left corner, inside the card (#323, #337), and its details (#580): the tier's
// words, then what of the filter the post meets, does not meet, does not say or says unclearly. A press
// opens it on every device; a mouse over the "i" too, as before. It is drawn over the whole page, under or
// over the "i" by the room there is, so no card's edge or bar cuts it. A press outside, Escape and any
// scrolling close it. The "i" itself is drawn by CSS, an icon and not text; the tier stays in the name of
// the card's own link, so a screen reader reads it without opening anything.
import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import type { Bar } from '../bar'
import type { CardData } from '../types'
import { whyGroups, type WhyGroup } from '../why'

const GAP = 8 // px, to the "i" and to the screen's edges
const LEAVE_MS = 180 // the mouse's way from the "i" to the details

export function WhyDetails({ card, groups, titleId }: { card: CardData; groups: WhyGroup[]; titleId: string }) {
  return (
    <>
      <p className={`why-head t-${card.glow ?? 'none'}`} id={titleId}>
        {card.tier_words}
      </p>
      {groups.map((group) => (
        <section key={group.state} className={`why-group is-${group.state}`}>
          <h3>{group.title}</h3>
          <dl>
            {group.rows.map((row) => (
              <div key={row.label}>
                <dt>{row.label}</dt>
                <dd>
                  {row.value && <span className="why-value">{row.value}</span>}
                  {row.value && row.asked && ', '}
                  {row.asked}
                </dd>
              </div>
            ))}
          </dl>
        </section>
      ))}
    </>
  )
}

export function WhyButton({ card, asked }: { card: CardData; asked: Bar }) {
  // "hover": only while the mouse is there, and the focus stays where it is
  const [open, setOpen] = useState<'press' | 'hover' | null>(null)
  const button = useRef<HTMLButtonElement>(null)
  const box = useRef<HTMLDivElement>(null)
  const leaving = useRef(0)
  const id = useId()

  useLayoutEffect(() => {
    const el = box.current
    const at = button.current?.getBoundingClientRect()
    if (!open || !el || !at) return
    const { clientWidth: width, clientHeight: height } = document.documentElement
    el.style.maxHeight = ''
    const [below, above] = [height - at.bottom - 2 * GAP, at.top - 2 * GAP]
    const under = el.offsetHeight <= below || below >= above
    el.style.maxHeight = `${under ? below : above}px`
    el.style.top = `${under ? at.bottom + GAP : at.top - GAP - el.offsetHeight}px`
    // from the "i"'s right edge leftwards, and never past the screen
    const left = Math.min(at.right - el.offsetWidth, width - GAP - el.offsetWidth)
    el.style.left = `${Math.max(GAP, left)}px`
    el.classList.toggle('is-over', !under)
    el.classList.add('is-open')
    if (open === 'press') el.focus({ preventScroll: true })
  }, [open])

  useEffect(() => {
    if (!open) return
    const inside = (event: Event) =>
      event.target instanceof Node && (box.current?.contains(event.target) || button.current?.contains(event.target))
    const onDown = (event: Event) => {
      if (!inside(event)) setOpen(null)
    }
    const onScroll = (event: Event) => {
      if (event.target !== box.current) setOpen(null)
    }
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' && event.key !== 'Tab') return
      if (box.current?.contains(document.activeElement)) button.current?.focus({ preventScroll: true })
      setOpen(null)
    }
    const close = () => setOpen(null)
    document.addEventListener('pointerdown', onDown, true)
    document.addEventListener('keydown', onKey)
    window.addEventListener('scroll', onScroll, { capture: true, passive: true })
    window.addEventListener('resize', close)
    return () => {
      document.removeEventListener('pointerdown', onDown, true)
      document.removeEventListener('keydown', onKey)
      window.removeEventListener('scroll', onScroll, { capture: true })
      window.removeEventListener('resize', close)
    }
  }, [open])
  useEffect(() => () => window.clearTimeout(leaving.current), [])

  const enter = (event: React.PointerEvent) => {
    window.clearTimeout(leaving.current)
    if (event.pointerType === 'mouse') setOpen((was) => was ?? 'hover')
  }
  const leave = (event: React.PointerEvent) => {
    if (event.pointerType !== 'mouse') return
    leaving.current = window.setTimeout(() => setOpen((was) => (was === 'hover' ? null : was)), LEAVE_MS)
  }

  return (
    <>
      <button
        ref={button}
        className={open ? 'info is-open' : 'info'}
        type="button"
        aria-label="למה המודעה מדורגת כך"
        aria-haspopup="dialog"
        aria-expanded={open !== null}
        aria-controls={open ? id : undefined}
        onPointerEnter={enter}
        onPointerLeave={leave}
        onClick={() => setOpen((was) => (was === 'press' ? null : 'press'))}
      />
      {open &&
        createPortal(
          <div
            ref={box}
            id={id}
            className="why"
            role="dialog"
            aria-labelledby={`${id}-head`}
            tabIndex={-1}
            onPointerEnter={enter}
            onPointerLeave={leave}
          >
            <WhyDetails card={card} groups={whyGroups(card, asked)} titleId={`${id}-head`} />
          </div>,
          document.body,
        )}
    </>
  )
}
